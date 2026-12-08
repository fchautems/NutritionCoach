package ch.nutritioncoach;

import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.SecretKey;

final class ApiKeyStore {
    private static final String ALIAS = "nutritioncoach_openai_aes_v1";
    private static final String RECORD = "openai_key_encrypted_v1";
    private final SharedPreferences prefs;

    ApiKeyStore(SharedPreferences prefs) {
        this.prefs = prefs;
    }

    boolean configured() {
        return prefs.contains(RECORD);
    }

    void save(String value) throws GeneralSecurityException, IOException {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        SecretKey key = (SecretKey) keyStore.getKey(ALIAS, null);
        if (key == null) {
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256).build());
            key = generator.generateKey();
        }
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key);
        byte[] plaintext = value.getBytes(StandardCharsets.UTF_8);
        try {
            String record = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":"
                    + Base64.encodeToString(cipher.doFinal(plaintext), Base64.NO_WRAP);
            if (!prefs.edit().putString(RECORD, record).commit()) {
                throw new IOException("Credential storage failed");
            }
        } finally {
            Arrays.fill(plaintext, (byte) 0);
        }
    }

    String load() throws GeneralSecurityException, IOException {
        String record = prefs.getString(RECORD, null);
        if (record == null) return null;
        String[] parts = record.split(":", -1);
        if (parts.length != 2) throw new GeneralSecurityException("Invalid credential record");
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        SecretKey key = (SecretKey) keyStore.getKey(ALIAS, null);
        if (key == null) throw new GeneralSecurityException("Missing encryption key");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
        byte[] plain = cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP));
        try {
            return new String(plain, StandardCharsets.UTF_8);
        } finally {
            Arrays.fill(plain, (byte) 0);
        }
    }

    boolean clear() {
        return prefs.edit().remove(RECORD).commit();
    }
}
