import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.io.File;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.List;

class SignStableApk {
    public static void main(String[] args) throws Exception {
        if (args.length != 4) throw new IllegalArgumentException("Expected keystore, password file, input APK and output APK");
        char[] password = Files.readString(Path.of(args[1])).strip().toCharArray();
        KeyStore store = KeyStore.getInstance("PKCS12");
        try (InputStream input = Files.newInputStream(Path.of(args[0]))) { store.load(input, password); }
        var key = (PrivateKey) store.getKey("nutritioncoach", password);
        Arrays.fill(password, '\0');
        var cert = (X509Certificate) store.getCertificate("nutritioncoach");
        var config = new ApkSigner.SignerConfig.Builder("nutritioncoach", key, List.of(cert)).build();
        File output = new File(args[3]);
        new ApkSigner.Builder(List.of(config)).setInputApk(new File(args[2])).setOutputApk(output)
                .setV1SigningEnabled(false).setV2SigningEnabled(true).setV3SigningEnabled(true)
                .setV4SigningEnabled(false).build().sign();
        var result = new ApkVerifier.Builder(output).setMinCheckedPlatformVersion(26).build().verify();
        if (!result.isVerified() || !result.isVerifiedUsingV2Scheme()
                || !result.isVerifiedUsingV3Scheme() || result.getSignerCertificates().size() != 1
                || !cert.equals(result.getSignerCertificates().get(0))) throw new IllegalStateException("Invalid signature");
        String fingerprint = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(cert.getEncoded()));
        if (!fingerprint.equals("427dc34c3490880f04d64ecd2a044203d8390fab31460b3d48961a24fcd92201"))
            throw new IllegalStateException("Unexpected stable APK signer");
        System.out.println("Verified Android v2/v3; SHA-256 signer: " + fingerprint);
    }
}
