package ch.nutritioncoach;

import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;

/** Portable, user-selected JSON document. Never exports credentials, journals or histories. */
final class ProfileBackup {
    private static final String PROFILE = "profile_v1";
    private static final String GOAL = "daily_goal_v1";
    private static final String FORMAT = "nutritioncoach-profile";
    private static final int VERSION = 1, MAX_BYTES = 64 * 1024;
    private final SharedPreferences prefs;

    ProfileBackup(SharedPreferences prefs) { this.prefs = prefs; }

    static Intent createDocument() {
        return new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/json").putExtra(Intent.EXTRA_TITLE, "NutritionCoach-profil.json");
    }

    static Intent openDocument() {
        return new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain"});
    }

    boolean hasProfile() { return prefs.getString(PROFILE, null) != null; }

    void exportTo(OutputStream stream, LocalDate today) throws IOException, JSONException {
        if (stream == null) throw new IOException("No output stream");
        JSONObject envelope;
        synchronized (prefs) {
            String raw = prefs.getString(PROFILE, null);
            if (raw == null) throw new JSONException("No saved profile");
            envelope = new JSONObject().put("format", FORMAT).put("version", VERSION)
                    .put("goal", integer(prefs.getInt(GOAL, 2000), 500, 10000))
                    .put("profile", cleanProfile(new JSONObject(raw), today));
        }
        stream.write(envelope.toString(2).getBytes(StandardCharsets.UTF_8));
    }

    Snapshot read(InputStream stream, LocalDate today) throws IOException, JSONException {
        if (stream == null) throw new IOException("No input stream");
        byte[] bytes = UiChannel.readLimited(stream, MAX_BYTES);
        String raw = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
        JSONTokener parser = new JSONTokener(raw.startsWith("\uFEFF") ? raw.substring(1) : raw);
        Object root = parser.nextValue();
        if (!(root instanceof JSONObject) || parser.nextClean() != 0) throw new JSONException("Invalid backup");
        JSONObject envelope = (JSONObject) root;
        if (!FORMAT.equals(envelope.get("format")) || integer(envelope.get("version"), VERSION, VERSION) != VERSION)
            throw new JSONException("Unknown backup format");
        int goal = integer(envelope.get("goal"), 500, 10000);
        return new Snapshot(cleanProfile(envelope.getJSONObject("profile"), today).toString(), goal);
    }

    boolean restore(Snapshot snapshot) throws JSONException {
        if (snapshot == null) return false;
        synchronized (prefs) {
            JSONObject profile = new JSONObject(snapshot.profile);
            String current = prefs.getString(PROFILE, null);
            if (current != null) {
                JSONObject weighIns = new JSONObject(current).optJSONObject("weighIns");
                if (weighIns != null) profile.put("weighIns", weighIns);
            }
            return prefs.edit().putString(PROFILE, profile.toString()).putInt(GOAL, snapshot.goal).commit();
        }
    }

    private static JSONObject cleanProfile(JSONObject input, LocalDate today) throws JSONException {
        String name = requiredText(input, "name").trim();
        if (name.isEmpty() || name.length() > 60) throw new JSONException("Invalid name");
        String sex = option(requiredText(input, "sex"), "female", "male", "other", "undisclosed");
        JSONObject profile = new JSONObject().put("name", name).put("sex", sex)
                .put("height", integer(input.get("height"), 50, 250)).put("weight", weight(input.get("weight")));
        String birth = date(optionalText(input, "birthDate"));
        if (!birth.isEmpty() && birth.compareTo(today.toString()) > 0) throw new JSONException("Invalid birth date");
        String movement = option(optionalText(input, "movement"), "", "seated", "mixed", "active");
        String sport = option(optionalText(input, "sport"), "", "none", "short", "weekly", "regular", "frequent");
        String goalMode = option(optionalText(input, "goalMode"), "", "maintain", "target");
        profile.put("birthDate", birth).put("movement", movement).put("sport", sport).put("goalMode", goalMode);
        if ("target".equals(goalMode)) profile.put("targetWeight", weight(input.get("targetWeight")))
                .put("deadline", date(optionalText(input, "deadline")));
        return profile;
    }

    private static int integer(Object input, int min, int max) throws JSONException {
        if (!(input instanceof Number)) throw new JSONException("Expected a number");
        double v = ((Number) input).doubleValue();
        if (!Double.isFinite(v) || v != Math.rint(v) || v < min || v > max)
            throw new JSONException("Number out of bounds");
        return (int) v;
    }

    private static double weight(Object input) throws JSONException {
        if (!(input instanceof Number)) throw new JSONException("Expected a weight");
        double v = ((Number) input).doubleValue();
        if (!Double.isFinite(v) || v < 10 || v > 500) throw new JSONException("Weight out of bounds");
        return Math.round(v * 100) / 100d;
    }

    private static String requiredText(JSONObject object, String key) throws JSONException {
        Object value = object.get(key);
        if (!(value instanceof String)) throw new JSONException("Expected text");
        return (String) value;
    }

    private static String optionalText(JSONObject object, String key) throws JSONException {
        return object.has(key) ? requiredText(object, key) : "";
    }

    private static String option(String value, String... choices) throws JSONException {
        for (String choice : choices) if (choice.equals(value)) return value;
        throw new JSONException("Invalid option");
    }

    private static String date(String value) throws JSONException {
        if (value.isEmpty()) return value;
        if (value.length() == 10 && !value.startsWith("0000")) {
            try { if (LocalDate.parse(value).toString().equals(value)) return value; }
            catch (DateTimeParseException ignored) { }
        }
        throw new JSONException("Invalid date");
    }

    static final class Snapshot {
        private final String profile;
        private final int goal;

        private Snapshot(String profile, int goal) { this.profile = profile; this.goal = goal; }
    }
}
