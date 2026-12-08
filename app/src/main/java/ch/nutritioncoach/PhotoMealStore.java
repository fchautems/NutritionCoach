package ch.nutritioncoach;

import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.UUID;

final class PhotoMealStore {
    private static final String KEY = "draft_meals_v1";
    private static final String JPEG = "data:image/jpeg;base64,";
    private final SharedPreferences prefs;

    PhotoMealStore(SharedPreferences prefs) { this.prefs = prefs; }

    private JSONArray entries() throws JSONException {
        return new JSONArray(prefs.getString(KEY, "[]"));
    }

    synchronized String day(String date) throws JSONException {
        JSONArray entries = entries(), selected = new JSONArray();
        for (int i = 0; i < entries.length(); i++) {
            JSONObject row = entries.getJSONObject(i);
            if (row.getString("date").equals(date)) selected.put(row);
        }
        return selected.toString();
    }

    synchronized boolean save(String id, String date, String time, String rawNote, String photo)
            throws JSONException {
        return save(id, date, time, rawNote, photo, null);
    }

    synchronized boolean save(String id, String date, String time, String rawNote, String photo, JSONObject nutrition)
            throws JSONException {
        if (id == null || date == null || time == null || rawNote == null || photo == null) return false;
        String note = rawNote.trim();
        if (date.length() != 10 || !time.matches("(?:[01][0-9]|2[0-3]):[0-5][0-9]")
                || note.length() > 300 || (note.isEmpty() && photo.isEmpty() && nutrition == null)) return false;
        try { LocalDate.parse(date); } catch (DateTimeParseException ex) { return false; }
        if (!photo.isEmpty() && (!photo.startsWith(JPEG) || photo.length() > 400_000)) return false;
        JSONObject row = new JSONObject()
                .put("id", id.isEmpty() ? UUID.randomUUID().toString() : id)
                .put("date", date).put("time", time).put("note", note).put("photo", photo);
        if (nutrition != null) row.put("nutrition", nutrition);
        JSONArray rows = entries();
        if (id.isEmpty()) rows.put(row);
        else {
            int index = index(rows, id);
            if (index == -1) return false;
            rows.put(index, row);
        }
        String value = rows.toString();
        return value.length() <= 4_000_000 && prefs.edit().putString(KEY, value).commit();
    }

    synchronized boolean remove(String id) throws JSONException {
        JSONArray rows = entries();
        int index = index(rows, id);
        if (index == -1) return false;
        rows.remove(index);
        return prefs.edit().putString(KEY, rows.toString()).commit();
    }

    private static int index(JSONArray rows, String id) throws JSONException {
        for (int i = 0; i < rows.length(); i++) if (rows.getJSONObject(i).getString("id").equals(id)) return i;
        return -1;
    }
}
