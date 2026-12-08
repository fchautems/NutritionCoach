package ch.nutritioncoach;

import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.text.Normalizer;
import java.util.Locale;

/** Durable private food profiles. Values are stored per 100 g, independently of meals. */
final class PersonalCatalogue {
    static final String KEY = "personal_foods_v1";
    static final int LIMIT = 1500;
    private final SharedPreferences prefs;
    PersonalCatalogue(SharedPreferences prefs) { this.prefs = prefs; }

    JSONObject read() throws JSONException {
        synchronized (prefs) { return new JSONObject(prefs.getString(KEY, "{}")); }
    }

    static String key(String name) {
        return Normalizer.normalize(name.toLowerCase(Locale.ROOT), Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "").replace("œ", "oe")
                .replaceAll("[^\\p{L}\\p{N}]+", " ").trim();
    }

    boolean remember(JSONObject meal) throws JSONException {
        JSONArray rows = MealNutrition.normalize(meal).getJSONArray("aliments");
        synchronized (prefs) {
            JSONObject entries = read();
            boolean changed = false;
            for (int i = 0; i < rows.length() && entries.length() < LIMIT; i++) {
                JSONObject row = rows.getJSONObject(i);
                String name = row.getString("aliment"), id = key(name);
                double grams = row.optDouble("grammes", -1);
                if (id.isEmpty() || entries.has(id) || grams <= 0) continue;
                JSONObject nutrients = new JSONObject();
                boolean known = false;
                for (String k : MealNutrition.AMOUNTS) if (!"grammes".equals(k)) {
                    double value = row.optDouble(k, Double.NaN) * 100 / grams;
                    if (Double.isFinite(value) && value >= 0 && value <= ("kcal".equals(k) ? 1000 : 100)) {
                        nutrients.put(k, Math.round(value * 1000) / 1000d); known = true;
                    } else nutrients.put(k, JSONObject.NULL);
                }
                if (!known) continue;
                entries.put(id, new JSONObject().put("name",name).put("category",row.getString("categorie"))
                        .put("portion",grams).put("per100g",nutrients));
                changed = true;
            }
            return !changed || prefs.edit().putString(KEY, entries.toString()).commit();
        }
    }

    static JSONObject validate(JSONObject source) throws JSONException {
        if (source.length() > LIMIT) throw new JSONException("Too many foods");
        JSONObject clean = new JSONObject();
        java.util.Iterator<String> ids = source.keys();
        while (ids.hasNext()) {
            String id = ids.next();
            JSONObject row = source.getJSONObject(id);
            String name = row.getString("name"), category = row.getString("category");
            if (name.trim().isEmpty() || name.length() > 150 || !id.equals(key(name)) || id.isEmpty()
                    || !MealNutrition.CATEGORIES.contains(category)) throw new JSONException("Invalid catalogue");
            double portion = numeric(row.get("portion"), 1e-9, 5000);
            JSONObject values = row.getJSONObject("per100g"), nutrients = new JSONObject();
            for (String k : MealNutrition.AMOUNTS) if (!"grammes".equals(k)) {
                Object v = values.get(k);
                nutrients.put(k, v == JSONObject.NULL ? v : numeric(v,0,"kcal".equals(k) ? 1000 : 100));
            }
            clean.put(id,new JSONObject().put("name",name).put("category",category)
                    .put("portion",portion).put("per100g",nutrients));
        }
        return clean;
    }

    static double numeric(Object value, double min, double max) throws JSONException {
        if (!(value instanceof Number)) throw new JSONException("Expected number");
        double n = ((Number)value).doubleValue();
        if (!Double.isFinite(n) || n < min || n > max) throw new JSONException("Invalid number");
        return n;
    }
}
