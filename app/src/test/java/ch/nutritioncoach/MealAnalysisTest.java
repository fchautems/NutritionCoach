package ch.nutritioncoach;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import static org.junit.Assert.*;

public class MealAnalysisTest {
    @Test public void requestTakesOnlyPhotoAndDescription() throws JSONException {
        String image = MealAnalysis.PREFIX + "abcd";
        JSONObject r = MealAnalysis.request("  poulet curry  ", image);
        assertFalse(r.getBoolean("store"));
        JSONArray parts = r.getJSONArray("input").getJSONObject(0).getJSONArray("content");
        assertEquals(2, parts.length());
        assertEquals("poulet curry", parts.getJSONObject(0).getString("text"));
        assertEquals(image, parts.getJSONObject(1).getString("image_url"));
        assertFalse(r.has("tools"));
        assertEquals(1, MealAnalysis.request("", image).getJSONArray("input").getJSONObject(0)
                .getJSONArray("content").length());
    }

    @Test(expected = IllegalArgumentException.class)
    public void noRemoteImageUrl() throws JSONException {
        MealAnalysis.request("", "https://example.org/photo.jpg");
    }

    @Test(expected = IllegalArgumentException.class)
    public void emptyDraftIsNotSent() throws JSONException {
        MealAnalysis.request("   ", "");
    }

    @Test public void estimatedValuesPreserveUnknowns() throws JSONException {
        JSONObject result = MealAnalysis.parse(response("completed", "output_text", JSONObject.NULL));
        JSONObject food = result.getJSONArray("aliments").getJSONObject(0);
        assertEquals("Poulet", food.getString("aliment"));
        assertTrue(food.isNull("grammes"));
        assertEquals(250d, food.getDouble("kcal"), 0);
        assertEquals(34d, food.getDouble("proteines"), 0);
        assertTrue(food.isNull("lipides"));
    }

    @Test(expected = JSONException.class)
    public void incompleteReplyIsNotDisplayed() throws JSONException {
        MealAnalysis.parse(response("incomplete", "output_text", 30));
    }

    @Test(expected = JSONException.class)
    public void refusalIsNotDisplayedAsAFood() throws JSONException {
        MealAnalysis.parse(response("completed", "refusal", 30));
    }

    @Test(expected = JSONException.class)
    public void impossibleQuantitiesAreRejected() throws JSONException {
        MealAnalysis.parse(response("completed", "output_text", -300));
    }

    private JSONObject response(String status, String kind, Object grams) throws JSONException {
        JSONObject food = new JSONObject().put("aliment", "Poulet").put("categorie", "proteines");
        for (String key : MealNutrition.AMOUNTS) food.put(key, JSONObject.NULL);
        food.put("grammes", grams).put("kcal", 250).put("proteines", 34).put("fibres", 0);
        JSONObject output = new JSONObject().put("note", "Estimation").put("aliments", new JSONArray().put(food));
        return new JSONObject().put("status", status).put("output", new JSONArray()
                .put(new JSONObject().put("type", "reasoning"))
                .put(new JSONObject().put("type", "message").put("content", new JSONArray().put(
                        new JSONObject().put("type", kind).put("text", output.toString())))));
    }
}
