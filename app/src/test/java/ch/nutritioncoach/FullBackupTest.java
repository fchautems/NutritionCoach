package ch.nutritioncoach;

import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;
import java.io.ByteArrayInputStream;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;
import static org.junit.Assert.*;

public class FullBackupTest {
    private static final LocalDate TODAY = LocalDate.of(2026,12,8);
    private static final String PHOTO = "data:image/jpeg;base64,YWJj";

    @Test public void allSavedDataInOneFileRestoresWithoutOverwritingOrDuplicating() throws Exception {
        Store source = new Store(), sourcePhotos = new Store();
        JournalStore journal = new JournalStore(source.prefs);
        assertTrue(journal.saveProfile("Camille","female","175","74.2"));
        assertTrue(journal.saveGoal("2100"));
        assertTrue(journal.addEntry("2026-12-06","lunch","Pain","220"));
        JSONObject profile = new JSONObject((String)source.data.get("profile_v1"));
        profile.put("weighIns",new JSONObject().put("2026-12-05",74.6)).put("apiKey","never export this");
        source.data.put("profile_v1",profile.toString());
        source.data.put("unrelated","never export this either");
        assertEquals(1,journal.mergeWithings(new JSONArray().put(new JSONObject().put("id","w1")
                .put("day","2026-12-06").put("time",1796540400000L).put("kg",74.3)
                .put("source","com.withings.wiscale2").put("offset","+01:00"))));
        JSONObject food = row("Boutefas",120,384);
        JSONObject meal = new JSONObject().put("aliments",new JSONArray().put(food)).put("note","Petite portion");
        assertTrue(new PersonalCatalogue(source.prefs).remember(meal));
        assertTrue(new PhotoMealStore(sourcePhotos.prefs).save("","2026-12-07","19:00","Repas du soir",PHOTO,meal));
        byte[] file = new FullBackup(source.prefs,sourcePhotos.prefs).export(TODAY);
        String serialized = new String(file,StandardCharsets.UTF_8);
        assertFalse(serialized.contains("never export"));
        JSONObject snapshot = FullBackup.read(new ByteArrayInputStream(file),TODAY);
        assertEquals("NutritionCoach archive format", "nutritioncoach-full", snapshot.getString("format"));
        assertEquals(PHOTO,snapshot.getJSONArray("photoMeals").getJSONObject(0).getString("photo"));
        assertEquals("com.withings.wiscale2",snapshot.getJSONObject("withingsWeights").getJSONObject("w1").getString("source"));
        assertEquals(320,snapshot.getJSONObject("personalFoods").getJSONObject("boutefas").getJSONObject("per100g").getInt("kcal"));

        Store dest = new Store(), destPhotos = new Store();
        dest.data.put("apiToken","destination secret");
        FullBackup importer = new FullBackup(dest.prefs,destPhotos.prefs);
        assertTrue(importer.restore(snapshot,TODAY));
        assertEquals(2100,dest.data.get("daily_goal_v1"));
        JournalStore local = new JournalStore(dest.prefs);
        assertTrue(local.saveGoal("2400"));
        assertTrue(local.addEntry("2026-12-08","dinner","Soupe","180"));
        assertTrue(importer.restore(snapshot,TODAY));
        JSONObject state = new JSONObject(local.read());
        assertEquals(2400,state.getInt("goal"));
        assertEquals(2,state.getJSONArray("entries").length());
        assertEquals(74.6,state.getJSONObject("profile").getJSONObject("weighIns").getDouble("2026-12-05"),0);
        JSONArray photos = new JSONArray(new PhotoMealStore(destPhotos.prefs).day("2026-12-07"));
        assertEquals(1,photos.length());
        assertEquals(PHOTO,photos.getJSONObject(0).getString("photo"));
        assertEquals(1,new PersonalCatalogue(dest.prefs).read().length());
        assertEquals("destination secret",dest.data.get("apiToken"));
    }

    @Test public void invalidBackupAndFailedImportDoNotReplaceExistingRecords() throws Exception {
        Store source = new Store(), sourcePhotos = new Store(), target = new Store(), targetPhotos = new Store();
        PhotoMealStore local = new PhotoMealStore(targetPhotos.prefs);
        assertTrue(local.save("","2026-12-08","18:00","À garder",PHOTO));
        assertTrue(new PhotoMealStore(sourcePhotos.prefs).save("","2026-12-08","19:00","À importer",PHOTO));
        byte[] bytes = new FullBackup(source.prefs,sourcePhotos.prefs).export(TODAY);
        JSONObject backup = FullBackup.read(new ByteArrayInputStream(bytes),TODAY);
        String before = local.day("2026-12-08");
        FullBackup restorer = new FullBackup(target.prefs,targetPhotos.prefs);
        target.rejectCommit = true;
        assertFalse(restorer.restore(backup,TODAY));
        assertEquals(before,local.day("2026-12-08"));
        backup.getJSONArray("photoMeals").getJSONObject(0).put("photo","http://invalid.example/image.jpg");
        assertThrows(JSONException.class,()->restorer.restore(backup,TODAY));
        assertEquals(before,local.day("2026-12-08"));
    }

    private static JSONObject row(String name, int grams, int kcal) throws Exception {
        JSONObject item = new JSONObject().put("aliment",name).put("categorie","proteines");
        for (String key : MealNutrition.AMOUNTS) item.put(key,JSONObject.NULL);
        return item.put("grammes",grams).put("kcal",kcal).put("proteines",16.8);
    }

    private static final class Store {
        final Map<String,Object> data = new HashMap<>();
        boolean rejectCommit;
        final SharedPreferences prefs = (SharedPreferences) Proxy.newProxyInstance(
                FullBackupTest.class.getClassLoader(),new Class[]{SharedPreferences.class},
                (proxy,method,args)->{
                    switch(method.getName()) {
                        case "getString": case "getInt":
                            return data.getOrDefault((String)args[0],args[1]);
                        case "edit": return editor();
                        default: throw new UnsupportedOperationException(method.getName());
                    }
                });
        SharedPreferences.Editor editor() {
            Map<String,Object> changes = new HashMap<>();
            return (SharedPreferences.Editor)Proxy.newProxyInstance(FullBackupTest.class.getClassLoader(),
                    new Class[]{SharedPreferences.Editor.class},(proxy,method,args)->{
                        switch(method.getName()) {
                            case "putString": case "putInt": changes.put((String)args[0],args[1]); return proxy;
                            case "remove": changes.put((String)args[0],null); return proxy;
                            case "commit":
                                if (rejectCommit) return false;
                                changes.forEach((k,v)->{if(v==null)data.remove(k);else data.put(k,v);});
                                return true;
                            default: throw new UnsupportedOperationException(method.getName());
                        }
                    });
        }
    }
}
