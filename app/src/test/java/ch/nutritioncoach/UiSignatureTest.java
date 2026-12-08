package ch.nutritioncoach;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;
import org.junit.Test;
import static org.junit.Assert.*;

public class UiSignatureTest {
    @Test public void acceptsSignedVersionAndRejectsTamperingOrDifferentKey() throws Exception {
        var gen = KeyPairGenerator.getInstance("EC");
        gen.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair key = gen.generateKeyPair();
        String publicKey = Base64.getEncoder().encodeToString(key.getPublic().getEncoded());
        String attackerKey = Base64.getEncoder().encodeToString(gen.generateKeyPair().getPublic().getEncoded());
        String checksum = "0123456789abcdef".repeat(4);
        Signature signer = Signature.getInstance("SHA256withECDSA");
        signer.initSign(key.getPrivate());
        signer.update(UiSignature.message(19, checksum));
        String signature = Base64.getEncoder().encodeToString(signer.sign());
        assertTrue(UiSignature.verify(publicKey, 19, checksum, signature));
        assertFalse(UiSignature.verify(publicKey, 20, checksum, signature));
        assertFalse(UiSignature.verify(publicKey, 19, "a".repeat(64), signature));
        assertFalse(UiSignature.verify(attackerKey, 19, checksum, signature));
        assertFalse(UiSignature.verify(publicKey, 19, checksum, ""));
        assertFalse(UiSignature.verify(publicKey, 19, checksum, "#"));
    }
}
