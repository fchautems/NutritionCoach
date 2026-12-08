package ch.nutritioncoach;

import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;

/** A single portable archive of saved data, excluding secrets and app/cache settings. */
final class FullBackup {
    private static final String PROFILE = "profile_v1", GOAL = "daily_goal_v1", ENTRIES = "entries_v1",
            WEIGHTS = "withings_weights_v1", PHOTOS = "draft_meals_v1";
    private static final String FORMAT = "nutritioncoach-full";
    private static final int MAX_BYTES = 10_000_000, PHOTO_LIMIT = 4_000_000;
    private final SharedPreferences journal, photos;

    FullBackup(SharedPreferences journal, SharedPreferences photos) {
        this.journal = journal; this.photos = photos;
    }

    byte[] export(LocalDate today) throws JSONException, IOException {
        synchronized (journal) { synchronized (photos) {
            String profile = journal.getString(PROFILE, null);
            JSONObject raw = new JSONObject().put("format",FORMAT).put("version",1)
                    .put("profile",profile == null ? JSONObject.NULL : new JSONObject(profile))
                    .put("goal",journal.getInt(GOAL,2000))
                    .put("entries",new JSONArray(journal.getString(ENTRIES,"[]")))
                    .put("photoMeals",new JSONArray(photos.getString(PHOTOS,"[]")))
                    .put("withingsWeights",new JSONObject(journal.getString(WEIGHTS,"{}")))
                    .put("personalFoods",new JSONObject(journal.getString(PersonalCatalogue.KEY,"{}")));
            JSONObject data = validate(raw, today);
            byte[] bytes = data.toString().getBytes(StandardCharsets.UTF_8);
            if (bytes.length > MAX_BYTES) throw new IOException("Backup too large");
            return bytes;
        }}
    }

    static JSONObject read(InputStream stream, LocalDate today) throws IOException, JSONException {
        if (stream == null) throw new IOException("No input");
        byte[] bytes = UiChannel.readLimited(stream, MAX_BYTES);
        String raw = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
        JSONTokener tokener = new JSONTokener(raw.startsWith("\uFEFF") ? raw.substring(1) : raw);
        Object parsed = tokener.nextValue();
        if (!(parsed instanceof JSONObject) || tokener.nextClean() != 0) throw new JSONException("Invalid backup");
        return validate((JSONObject) parsed, today);
    }

    private static JSONObject validate(JSONObject input, LocalDate today) throws JSONException {
        if (!FORMAT.equals(input.get("format")) || whole(input.get("version"),1,1)!=1)
            throw new JSONException("Unsupported backup format");
        int goal = whole(input.get("goal"),500,10000);
        Object profile = input.get("profile");
        JSONObject clean = new JSONObject().put("format",FORMAT).put("version",1).put("goal",goal);
        if (profile != JSONObject.NULL) {
            JSONObject raw = input.getJSONObject("profile");
            JSONObject normalized = ProfileBackup.cleanProfile(raw,today);
            JSONObject measurements = raw.optJSONObject("weighIns");
            if (measurements != null) {
                JSONObject weights = new JSONObject();
                for (Iterator<String> keys = measurements.keys(); keys.hasNext();) {
                    String key = keys.next(); validDate(key);
                    weights.put(key,PersonalCatalogue.numeric(measurements.get(key),10,500));
                }
                normalized.put("weighIns",weights);
            }
            clean.put("profile",normalized);
        } else clean.put("profile",JSONObject.NULL);
        JSONObject withings = input.getJSONObject("withingsWeights"), weighIns = new JSONObject();
        Iterator<String> ids = withings.keys();
        while (ids.hasNext()) {
            String id = ids.next(); if (id.isEmpty() || id.length() > 200) throw new JSONException("Invalid measurement ID");
            JSONObject row = withings.getJSONObject(id);
            String day = bounded(row,"day",10,false); validDate(day);
            JSONObject weight = new JSONObject().put("id",id).put("day",day)
                    .put("time", (long)PersonalCatalogue.numeric(row.get("time"),0,Long.MAX_VALUE))
                    .put("kg",PersonalCatalogue.numeric(row.get("kg"),10,500));
            if (row.has("offset")) weight.put("offset",bounded(row,"offset",15,true));
            if (row.has("source")) weight.put("source",bounded(row,"source",240,true));
            weighIns.put(id,weight);
        }
        JSONArray photoMeals = meals(input.getJSONArray("photoMeals"),true);
        if (photoMeals.toString().length() > PHOTO_LIMIT) throw new JSONException("Photo journal too large");
        return clean.put("entries",meals(input.getJSONArray("entries"),false))
                .put("photoMeals",photoMeals).put("withingsWeights",weighIns)
                .put("personalFoods",PersonalCatalogue.validate(input.getJSONObject("personalFoods")));
    }

    private static JSONArray meals(JSONArray rows, boolean photo) throws JSONException {
        if (rows.length() > 50000) throw new JSONException("Too many entries");
        JSONArray result = new JSONArray();
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < rows.length(); i++) {
            JSONObject row = rows.getJSONObject(i);
            String id = bounded(row,"id",150,false);
            if (!seen.add(id)) throw new JSONException("Duplicate meal ID");
            String date = bounded(row,"date",10,false);
            validDate(date);
            JSONObject clean = new JSONObject().put("id",id).put("date",date);
            if (photo) {
                String time = bounded(row,"time",5,false), note = bounded(row,"note",300,true);
                String pic = bounded(row,"photo",400000,true);
                if (!time.matches("(?:[01][0-9]|2[0-3]):[0-5][0-9]") ||
                        (!pic.isEmpty() && !pic.matches("data:image/jpeg;base64,[a-zA-Z0-9+/]+={0,2}"))) {
                    throw new JSONException("Invalid photo meal");
                }
                clean.put("time",time).put("note",note).put("photo",pic);
                if (row.has("nutrition")) clean.put("nutrition",MealNutrition.normalize(row.getJSONObject("nutrition")));
            } else {
                clean.put("name",bounded(row,"name",80,false)).put("kcal",whole(row.get("kcal"),1,10000));
                if (row.has("meal")) {
                    String section = bounded(row,"meal",9,false);
                    if (!section.matches("breakfast|lunch|dinner")) throw new JSONException("Invalid meal");
                    clean.put("meal",section);
                }
            }
            result.put(clean);
        }
        return result;
    }

    /** Additive, idempotent restore. Existing rows win conflicts. */
    boolean restore(JSONObject snapshot, LocalDate today) throws JSONException {
        JSONObject input = validate(snapshot,today);
        synchronized (journal) { synchronized (photos) {
            String oldPhotos = photos.getString(PHOTOS,null);
            JSONArray combinedPhotos = mergeRows(new JSONArray(oldPhotos == null ? "[]" : oldPhotos),input.getJSONArray("photoMeals"));
            JSONArray combinedEntries = mergeRows(new JSONArray(journal.getString(ENTRIES,"[]")),input.getJSONArray("entries"));
            JSONObject weights = mergeKeys(new JSONObject(journal.getString(WEIGHTS,"{}")),input.getJSONObject("withingsWeights"));
            JSONObject foods = mergeKeys(new JSONObject(journal.getString(PersonalCatalogue.KEY,"{}")),input.getJSONObject("personalFoods"));
            String serializedPhotos = combinedPhotos.toString();
            if (serializedPhotos.length() > PHOTO_LIMIT || foods.length() > PersonalCatalogue.LIMIT) return false;
            String profile = journal.getString(PROFILE,null);
            JSONObject importedProfile = input.optJSONObject("profile");
            SharedPreferences.Editor next = journal.edit().putString(ENTRIES,combinedEntries.toString())
                    .putString(WEIGHTS,weights.toString()).putString(PersonalCatalogue.KEY,foods.toString());
            if (profile == null && importedProfile != null) {
                next.putString(PROFILE,importedProfile.toString()).putInt(GOAL,input.getInt("goal"));
            } else if (profile != null && importedProfile != null && importedProfile.optJSONObject("weighIns") != null) {
                JSONObject current = new JSONObject(profile), previous = current.optJSONObject("weighIns");
                current.put("weighIns",mergeKeys(previous == null ? new JSONObject() : previous,
                        importedProfile.getJSONObject("weighIns")));
                next.putString(PROFILE,current.toString());
            }
            if (!photos.edit().putString(PHOTOS,serializedPhotos).commit()) return false;
            if (next.commit()) return true;
            SharedPreferences.Editor rollback = photos.edit();
            if (oldPhotos == null) rollback.remove(PHOTOS); else rollback.putString(PHOTOS,oldPhotos);
            rollback.commit();
            return false;
        }}
    }

    private static JSONObject mergeKeys(JSONObject current, JSONObject incoming) throws JSONException {
        for (Iterator<String> keys = incoming.keys(); keys.hasNext();) {
            String key = keys.next(); if (!current.has(key)) current.put(key,incoming.get(key));
        }
        return current;
    }

    private static JSONArray mergeRows(JSONArray current, JSONArray incoming) throws JSONException {
        Set<String> seen = new HashSet<>();
        for (int i=0;i<current.length();i++) seen.add(current.getJSONObject(i).getString("id"));
        for (int i=0;i<incoming.length();i++) {
            JSONObject row = incoming.getJSONObject(i); if (seen.add(row.getString("id"))) current.put(row);
        }
        return current;
    }

    private static int whole(Object value,int min,int max) throws JSONException {
        double n = PersonalCatalogue.numeric(value,min,max);
        if (n != Math.rint(n)) throw new JSONException("Expected integer");
        return (int)n;
    }

    private static String bounded(JSONObject obj,String name,int max,boolean blank) throws JSONException {
        Object value = obj.get(name);
        if (!(value instanceof String) || ((String)value).length() > max
                || (!blank && ((String)value).trim().isEmpty())) throw new JSONException("Invalid field " + name);
        return (String)value;
    }

    private static void validDate(String day) throws JSONException {
        try { if (day.length() == 10 && LocalDate.parse(day).toString().equals(day)) return; }
        catch (RuntimeException ignored) {}
        throw new JSONException("Invalid date");
    }
}
