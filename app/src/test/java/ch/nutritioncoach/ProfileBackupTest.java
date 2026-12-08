package ch.nutritioncoach;

import android.content.SharedPreferences;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;

import static org.junit.Assert.*;

public class ProfileBackupTest {
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 8);
    private static final String PROFILE = "profile_v1", GOAL = "daily_goal_v1";

    @Test public void exportsOnlyAllowlistedFieldsAndRestoresWithoutAffectingDestinationJournal() throws Exception {
        Map<String, Object> source = new HashMap<>();
        JSONObject sourceProfile = example().put("apiKey", "secret-inside-legacy-profile")
                .put("weighIns", new JSONObject().put("2026-12-08", 70.4));
        source.put(PROFILE, sourceProfile.toString());
        source.put(GOAL, 2210);
        source.put("entries_v1", "source meals");
        source.put("openai_key", "source secret");
        ByteArrayOutputStream file = new ByteArrayOutputStream();
        new ProfileBackup(prefs(source)).exportTo(file, TODAY);

        String json = file.toString("UTF-8");
        assertFalse(json.contains("secret"));
        assertFalse(json.contains("source meals"));
        assertFalse(json.contains("weighIns"));

        Map<String, Object> target = new HashMap<>();
        target.put(PROFILE, example().put("name", "Old name")
                .put("weighIns", new JSONObject().put("2026-12-05", 73)).toString());
        target.put("entries_v1", "target meals");
        target.put("withings_weights_v1", "target Withings");
        target.put("openai_key", "target secret");
        ProfileBackup restore = new ProfileBackup(prefs(target));
        assertTrue(restore.restore(restore.read(input(json), TODAY)));
        JSONObject after = new JSONObject((String) target.get(PROFILE));
        assertEquals("Camille", after.getString("name"));
        assertEquals("1988-02-29", after.getString("birthDate"));
        assertEquals(73, after.getJSONObject("weighIns").getInt("2026-12-05"));
        assertEquals(2210, target.get(GOAL));
        assertEquals("target meals", target.get("entries_v1"));
        assertEquals("target Withings", target.get("withings_weights_v1"));
        assertEquals("target secret", target.get("openai_key"));
    }

    @Test public void invalidFileCannotReplaceProfile() throws Exception {
        Map<String, Object> values = new HashMap<>();
        values.put(PROFILE, example().toString());
        ProfileBackup service = new ProfileBackup(prefs(values));
        JSONObject envelope = new JSONObject().put("format", "nutritioncoach-profile")
                .put("version", 1).put("goal", 2200).put("profile", example().put("height", 199.5));
        assertThrows(JSONException.class, () -> service.read(input(envelope.toString()), TODAY));
        envelope.getJSONObject("profile").put("height", 169);
        assertThrows(JSONException.class, () -> service.read(input(envelope + " unrelated"), TODAY));
        envelope.getJSONObject("profile").put("birthDate", "2027-01-01");
        assertThrows(JSONException.class, () -> service.read(input(envelope.toString()), TODAY));
        assertThrows(IOException.class, () -> service.read(new ByteArrayInputStream(new byte[70000]), TODAY));
        assertEquals(1, values.size());
        assertEquals(169, new JSONObject((String) values.get(PROFILE)).getInt("height"));
    }

    @Test public void olderMinimalProfileFileCanBeRestoredInAnEmptyInstallation() throws Exception {
        Map<String, Object> values = new HashMap<>();
        ProfileBackup service = new ProfileBackup(prefs(values));
        assertFalse(service.hasProfile());
        JSONObject legacy = new JSONObject().put("name", "Camille").put("sex", "female")
                .put("height", 170).put("weight", 68.25);
        assertTrue(service.restore(service.read(input(new JSONObject().put("format", "nutritioncoach-profile")
                .put("version", 1).put("goal", 1900).put("profile", legacy).toString()), TODAY)));
        assertTrue(service.hasProfile());
        JSONObject restored = new JSONObject((String) values.get(PROFILE));
        assertEquals(68.25d, restored.getDouble("weight"), 0d);
        assertEquals("", restored.getString("goalMode"));
    }

    private static JSONObject example() throws Exception {
        return new JSONObject().put("name", "Camille").put("sex", "female").put("height", 169)
                .put("weight", 70.4).put("birthDate", "1988-02-29").put("movement", "mixed")
                .put("sport", "weekly").put("goalMode", "target").put("targetWeight", 68)
                .put("deadline", "2027-02-20");
    }

    private static ByteArrayInputStream input(String s) {
        return new ByteArrayInputStream(s.getBytes(StandardCharsets.UTF_8));
    }

    private static SharedPreferences prefs(Map<String, Object> values) {
        return (SharedPreferences) Proxy.newProxyInstance(ProfileBackupTest.class.getClassLoader(),
                new Class<?>[]{SharedPreferences.class}, (p, method, args) -> {
                    switch (method.getName()) {
                        case "getString":
                        case "getInt": return values.getOrDefault((String) args[0], args[1]);
                        case "edit": return editor(values);
                        default: throw new UnsupportedOperationException(method.getName());
                    }
                });
    }

    private static SharedPreferences.Editor editor(Map<String, Object> values) {
        Map<String, Object> staged = new HashMap<>();
        return (SharedPreferences.Editor) Proxy.newProxyInstance(ProfileBackupTest.class.getClassLoader(),
                new Class<?>[]{SharedPreferences.Editor.class}, (p, method, args) -> {
                    switch (method.getName()) {
                        case "putString":
                        case "putInt": staged.put((String) args[0], args[1]); return p;
                        case "commit": values.putAll(staged); return true;
                        default: throw new UnsupportedOperationException(method.getName());
                    }
                });
    }
}
