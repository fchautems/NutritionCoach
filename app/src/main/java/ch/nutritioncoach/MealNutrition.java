package ch.nutritioncoach;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.List;
import java.util.Arrays;

final class MealNutrition {
    static final String[] AMOUNTS = {"grammes", "kcal", "proteines", "glucides", "lipides",
            "fibres", "sucres", "satures", "sel"};
    static final List<String> CATEGORIES = Arrays.asList("proteines", "feculents", "legumes", "fruits",
            "laitiers", "sauces", "boissons", "desserts", "plats", "autres");

    static JSONObject schema() throws JSONException {
        JSONObject fields = new JSONObject()
                .put("aliment", new JSONObject().put("type", "string"))
                .put("categorie", new JSONObject().put("type", "string").put("enum", new JSONArray(CATEGORIES)));
        JSONArray required = new JSONArray().put("aliment").put("categorie");
        JSONObject number = new JSONObject().put("type", new JSONArray().put("number").put("null"));
        for (String amount : AMOUNTS) {
            fields.put(amount, number);
            required.put(amount);
        }
        JSONObject food = object(fields, required);
        return object(new JSONObject().put("aliments", new JSONObject().put("type", "array").put("items", food))
                .put("note", new JSONObject().put("type", "string")), new JSONArray().put("aliments").put("note"));
    }

    private static JSONObject object(JSONObject fields, JSONArray required) throws JSONException {
        return new JSONObject().put("type", "object").put("additionalProperties", false)
                .put("properties", fields).put("required", required);
    }

    static double max(String key) {
        switch (key) {
            case "kcal": return 10000;
            case "grammes": return 5000;
            case "sel": return 100;
            default: return 5000;
        }
    }

    static JSONObject normalize(JSONObject input) throws JSONException {
        Object itsNote = input.get("note");
        if (!(itsNote instanceof String) || ((String) itsNote).length() > 1000)
            throw new JSONException("bad note");
        JSONArray foods = input.getJSONArray("aliments");
        if (foods.length() > 16) throw new JSONException("too many items");
        JSONArray clean = new JSONArray();
        for (int i = 0; i < foods.length(); i++) {
            JSONObject item = foods.getJSONObject(i);
            Object name = item.get("aliment");
            String category = item.getString("categorie");
            if (!(name instanceof String) || ((String) name).trim().isEmpty() || ((String) name).length() > 150
                    || !CATEGORIES.contains(category)) throw new JSONException("bad food");
            JSONObject row = new JSONObject().put("aliment", ((String) name).trim()).put("categorie", category);
            for (String key : AMOUNTS) {
                Object value = item.get(key);
                if (value == JSONObject.NULL) {
                    row.put(key, value);
                } else {
                    if (!(value instanceof Number)) throw new JSONException("bad amount");
                    double n = ((Number) value).doubleValue();
                    if (!Double.isFinite(n) || n < 0 || n > max(key)) throw new JSONException("bad amount");
                    row.put(key, n);
                }
            }
            clean.put(row);
        }
        return new JSONObject().put("aliments", clean).put("note", itsNote);
    }
}
