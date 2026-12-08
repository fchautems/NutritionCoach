package ch.nutritioncoach;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;

/** An interface release must be signed by the key pinned in the Android app. */
final class UiSignature {
    static final int PROTOCOL = 2;
    static final String RELEASE_KEY = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEBSNQQ7iB1RjkewPmC04eAkCAx8o79bgy2OnKdxI5AeGCu+kar/LSWHUiJZYJllZWUoKIRJHHu/4llBIBlInfFg==";

    static byte[] message(int version, String sha256) {
        return ("nutritioncoach-ui-v2\n" + version + "\n" + sha256 + "\n").getBytes(StandardCharsets.US_ASCII);
    }

    static boolean verify(String publicKey, int version, String sha256, String encodedSignature) {
        if (version <= 0 || sha256 == null || !sha256.matches("[0-9a-f]{64}")
                || encodedSignature == null || encodedSignature.isEmpty() || encodedSignature.length() > 120)
            return false;
        try {
            Signature check = Signature.getInstance("SHA256withECDSA");
            check.initVerify(KeyFactory.getInstance("EC").generatePublic(
                    new X509EncodedKeySpec(Base64.getDecoder().decode(publicKey))));
            check.update(message(version, sha256));
            return check.verify(Base64.getDecoder().decode(encodedSignature));
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            return false;
        }
    }
}
