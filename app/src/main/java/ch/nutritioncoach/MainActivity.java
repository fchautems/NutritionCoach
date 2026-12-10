package ch.nutritioncoach;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.health.connect.HealthConnectManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.text.InputFilter;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final int CREAM = Color.rgb(252, 248, 241);
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    private static final int WITHINGS_PERMISSION = 42;
    private static final int PICK_MEAL_PHOTO = 43;
    private static final int STEPS_PERMISSION = 44;
    private static final int CAPTURE_MEAL_PHOTO = 45;
    private static final int PROFILE_IMPORT = 46;
    private static final int PROFILE_EXPORT = 47;
    private static final int FULL_IMPORT = 48, FULL_EXPORT = 49;
    private static final String REJECTED_VERSION = "rejected_interface_v1";

    private WebView web;
    private SharedPreferences prefs;
    private UiChannel channel;
    private JournalStore journal;
    private ApiKeyStore apiKey;
    private PhotoMealStore photoMeals;
    private ProfileBackup profileBackup;
    private PersonalCatalogue personalCatalogue;
    private FullBackup fullBackup;
    private SharedPreferences photoPrefs;
    private AlertDialog apiKeyDialog;
    private UiChannel.Package loading;
    private boolean loadingStaged;
    private boolean ready;
    private boolean checkedAtStartup;
    private volatile int version;
    private volatile int loadId;
    private volatile String status = "idle";
    private String bundledHtml;
    private volatile boolean withingsSupported;
    private volatile String withingsStatus = "idle";
    private volatile int withingsAdded;
    private volatile int withingsReadCount;
    private volatile boolean withingsHistoryUsed;
    private boolean requestingWithings;
    private boolean mealAnalysisBusy;
    private LocalDate stepsPermissionDay;
    private int stepsReadId;
    private boolean pickingPhoto;
    private int photoOpening;
    private int photoRequest;

    @Override
    @SuppressWarnings("deprecation")
    public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(CREAM);
        getWindow().setNavigationBarColor(CREAM);
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        prefs = getSharedPreferences("nutrition_coach", MODE_PRIVATE);
        journal = new JournalStore(prefs);
        profileBackup = new ProfileBackup(prefs);
        photoPrefs = getSharedPreferences("nutrition_photo_meals", MODE_PRIVATE);
        photoMeals = new PhotoMealStore(photoPrefs);
        personalCatalogue = new PersonalCatalogue(prefs);
        fullBackup = new FullBackup(prefs, photoPrefs);
        apiKey = new ApiKeyStore(getSharedPreferences("nutrition_credentials", MODE_PRIVATE));
        channel = new UiChannel(getFilesDir(), stableBuild());
        withingsSupported = Build.VERSION.SDK_INT >= 34 && WithingsReader.available(this);
        try (InputStream stream = getAssets().open("nutritioncoach.html")) {
            bundledHtml = new String(UiChannel.readLimited(stream, 512 * 1024), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("The offline interface is missing", e);
        }

        web = new WebView(this);
        web.setBackgroundColor(CREAM);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setBlockNetworkLoads(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                // The whole document is loaded by the host. It needs no network subresources.
                return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
            }
        });
        web.addJavascriptInterface(new Bridge(), "NutritionHost");
        setContentView(web);

        if (testAnalysisBuild()) {
            status = "test_apk";
            openInterface(null, false);
        } else {
            UiChannel.Package staged = channel.staged();
            openInterface(staged != null ? staged : channel.active(), staged != null);
        }
    }

    private void openInterface(UiChannel.Package candidate, boolean staged) {
        ready = false;
        loading = candidate;
        loadingStaged = staged;
        version = candidate == null ? UiChannel.BUNDLED_VERSION : candidate.version;
        int opening = ++loadId;
        String html = candidate == null ? bundledHtml : candidate.html;
        String document = html.replace("<!-- nutrition-boot -->",
                "<script>window.nutritionOpening = " + opening + ";</script>");
        web.loadDataWithBaseURL(ORIGIN + "/", document, "text/html", "UTF-8", null);
        if (candidate != null) {
            ui.postDelayed(() -> {
                if (opening != loadId || ready || isDestroyed()) return;
                prefs.edit().putInt(REJECTED_VERSION, candidate.version).apply();
                channel.discard(staged);
                status = "failed";
                openInterface(staged ? channel.active() : null, false);
            }, 5000);
        }
    }

    private void interfaceReady(int opening) {
        if (opening != loadId || ready || isDestroyed()) return;
        ready = true;
        web.clearHistory();
        if (loadingStaged) {
            try {
                channel.promote(loading);
                status = "applied";
            } catch (IOException | JSONException e) {
                status = "failed";
            }
            announceStatus();
        }
        if (!checkedAtStartup) {
            checkedAtStartup = true;
            checkUpdate();
        }
    }

    private void checkUpdate() {
        if (isDestroyed() || !ready || testAnalysisBuild() || "checking".equals(status)) return;
        int currentVersion = Math.max(version, prefs.getInt(REJECTED_VERSION, 0));
        status = "checking";
        announceStatus();
        worker.execute(() -> {
            String result;
            try {
                result = channel.check(currentVersion) ? "available" : "current";
            } catch (IOException | JSONException e) {
                UiChannel.Package staged = channel.staged();
                result = staged != null && staged.version > currentVersion ? "available" : "unavailable";
            }
            String next = result;
            ui.post(() -> {
                if (isDestroyed()) return;
                status = next;
                announceStatus();
            });
        });
    }

    private void announceStatus() {
        web.evaluateJavascript("window.dispatchEvent(new Event('nutrition-update'))", null);
    }

    @Override protected void onResume() {
        super.onResume();
        if (withingsSupported && hasWeightPermission()) importWithings(false);
        web.evaluateJavascript("window.dispatchEvent(new Event('nutrition-resume'))", null);
    }

    private boolean hasWeightPermission() {
        return checkSelfPermission(WithingsReader.WEIGHT) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean supportsHistoryPermission() {
        try {
            getPackageManager().getPermissionInfo(WithingsReader.HISTORY, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private void importWithings(boolean interactive) {
        if (!withingsSupported || isDestroyed() || requestingWithings || "reading".equals(withingsStatus)) return;
        if (!hasWeightPermission()) {
            if (!interactive) return;
            requestingWithings = true;
            requestPermissions(supportsHistoryPermission()
                    ? new String[]{WithingsReader.WEIGHT, WithingsReader.HISTORY}
                    : new String[]{WithingsReader.WEIGHT}, WITHINGS_PERMISSION);
            return;
        }

        withingsAdded = 0;
        withingsReadCount = 0;
        setWithingsStatus("reading");
        readWithings(checkSelfPermission(WithingsReader.HISTORY) == PackageManager.PERMISSION_GRANTED);
    }

    private void readWithings(boolean history) {
        withingsHistoryUsed = history;
        WithingsReader.read(this, history, getMainExecutor(), records -> {
            if (isDestroyed()) return;
            if (records.length() == 0) {
                WithingsReader.checkAnyWeight(this, history, getMainExecutor(), any -> {
                    if (!isDestroyed()) setWithingsStatus(any ? "unmatched-weight" : "no-weight");
                }, () -> {
                    if (!isDestroyed()) setWithingsStatus("empty");
                });
                return;
            }
            worker.execute(() -> {
                int added;
                try {
                    added = journal.mergeWithings(records);
                } catch (JSONException e) {
                    added = -1;
                }
                int count = added;
                ui.post(() -> {
                    if (isDestroyed()) return;
                    withingsAdded = Math.max(0, count);
                    withingsReadCount = records.length();
                    setWithingsStatus(count < 0 ? "error" : "done");
                });
            });
        }, result -> {
            if (isDestroyed()) return;
            if (history && "denied".equals(result) && hasWeightPermission()) readWithings(false);
            else setWithingsStatus(result);
        });
    }

    private void setWithingsStatus(String status) {
        withingsStatus = status;
        web.evaluateJavascript("window.dispatchEvent(new Event('nutrition-withings'))", null);
    }

    private void announceApiKey() {
        if (!isDestroyed()) web.evaluateJavascript("window.dispatchEvent(new Event('nutrition-api-key'))", null);
    }

    private void openApiKeySettings() {
        if (isDestroyed() || !ready || apiKeyDialog != null) return;
        EditText field = new EditText(this);
        field.setHint("Clé API OpenAI");
        field.setContentDescription("Clé API OpenAI");
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        field.setSingleLine(true);
        field.setFilters(new InputFilter[]{new InputFilter.LengthFilter(512)});
        field.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        field.setSaveEnabled(false);
        FrameLayout container = new FrameLayout(this);
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        container.setPaddingRelative(pad, 0, pad, 0);
        container.addView(field);
        AlertDialog.Builder builder = new AlertDialog.Builder(this)
                .setTitle("Clé API OpenAI")
                .setMessage(apiKey.configured()
                        ? "Une clé est enregistrée. Colle une nouvelle clé pour la remplacer."
                        : personalAnalysisBuild()
                          ? "Utilise une clé de projet dédiée et limitée. Elle reste chiffrée sur ce téléphone. Pour régler ce qui est envoyé, consulte l’écran repas."
                          : "La clé est chiffrée sur ce téléphone. Elle n’est pas encore utilisée dans cette version.")
                .setView(container)
                .setNegativeButton("Annuler", null)
                .setPositiveButton("Enregistrer", null);
        if (apiKey.configured()) builder.setNeutralButton("Supprimer", null);
        AlertDialog dialog = builder.create();
        apiKeyDialog = dialog;
        dialog.setOnDismissListener(ignored -> {
            field.getText().clear();
            apiKeyDialog = null;
            announceApiKey();
        });
        if (dialog.getWindow() != null) {
            dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(ignored -> {
            String value = field.getText().toString().trim();
            if (value.length() < 12 || value.codePoints().anyMatch(c -> c <= 32 || c >= 127)) {
                field.setError("Colle une clé API valide, sans espaces.");
                return;
            }
            try {
                apiKey.save(value);
                dialog.dismiss();
            } catch (GeneralSecurityException | IOException | RuntimeException e) {
                field.setError("La clé n’a pas pu être chiffrée. Elle n’a pas été enregistrée.");
            }
        });
        if (apiKey.configured()) {
            dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(ignored -> {
                if (apiKey.clear()) dialog.dismiss();
                else Toast.makeText(this, "La clé n’a pas pu être supprimée.", Toast.LENGTH_SHORT).show();
            });
        }
    }

    private boolean stableBuild() {
        return "ch.nutritioncoach.stable".equals(getPackageName());
    }

    private boolean testAnalysisBuild() {
        return "ch.nutritioncoach.isolated.journal".equals(getPackageName());
    }

    private boolean personalAnalysisBuild() {
        return stableBuild() || testAnalysisBuild();
    }

    private void publishAnalysis(int opening, int request, String outcome, JSONObject result) {
        if (!ready || isDestroyed() || opening != loadId) return;
        web.evaluateJavascript("window.dispatchEvent(new CustomEvent('nutrition-analysis',{detail:{"
                + "request:" + request + ",status:" + JSONObject.quote(outcome)
                + ",result:" + (result == null ? "null" : result.toString()) + "}}))", null);
    }

    private void analyzeDraft(int request, String note, String photo) {
        if (!personalAnalysisBuild() || isDestroyed() || !ready) return;
        int opening = loadId;
        if (mealAnalysisBusy) { publishAnalysis(opening, request, "busy", null); return; }
        if (!apiKey.configured()) { publishAnalysis(opening, request, "no_key", null); return; }
        mealAnalysisBusy = true;
        worker.execute(() -> {
            String status = "error";
            JSONObject result = null;
            try {
                JSONObject payload = MealAnalysis.request(note, photo);
                String key = apiKey.load();
                if (key == null) {
                    status = "no_key";
                } else {
                    result = MealAnalysis.call(payload, key);
                    status = "ok";
                }
            } catch (MealAnalysis.ProviderError e) {
                status = e.status == 401 || e.status == 403 ? "key"
                        : e.status == 429 ? "quota" : "error";
            } catch (GeneralSecurityException e) {
                status = "key";
            } catch (IOException | JSONException | RuntimeException e) {
                // No credentials, meal contents or raw service errors are logged or exposed.
            }
            final String outcome = status;
            final JSONObject meal = result;
            ui.post(() -> {
                mealAnalysisBusy = false;
                publishAnalysis(opening, request, outcome, meal);
            });
        });
    }

    @SuppressWarnings("deprecation")
    private void openMealGallery(int request) {
        if (isDestroyed() || !ready) return;
        if (pickingPhoto) {
            sendMealPhoto(loadId, request, "busy", null);
            return;
        }
        photoOpening = loadId;
        photoRequest = request;
        pickingPhoto = true;
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                try {
                    startActivityForResult(MealPhotoPicker.photos(), PICK_MEAL_PHOTO);
                    return;
                } catch (ActivityNotFoundException unavailable) {
                    // Use the document picker only where the photo picker is unavailable.
                }
            }
            startActivityForResult(MealPhotoPicker.documents(), PICK_MEAL_PHOTO);
        } catch (ActivityNotFoundException | SecurityException e) {
            pickingPhoto = false;
            sendMealPhoto(photoOpening, request, "unavailable", null);
        }
    }

    @SuppressWarnings("deprecation")
    private void launchMealCamera(int request) {
        if (isDestroyed() || !ready) return;
        if (pickingPhoto) { sendMealPhoto(loadId, request, "busy", null); return; }
        photoOpening = loadId;
        photoRequest = request;
        pickingPhoto = true;
        try {
            startActivityForResult(new Intent(MediaStore.ACTION_IMAGE_CAPTURE), CAPTURE_MEAL_PHOTO);
        } catch (ActivityNotFoundException | SecurityException e) {
            pickingPhoto = false;
            sendMealPhoto(photoOpening, request, "unavailable", null);
        }
    }

    @SuppressWarnings("deprecation")
    private void chooseProfileBackup(boolean restore) {
        if (!ready || isDestroyed()) return;
        if (!restore && !profileBackup.hasProfile()) {
            backupNotice("Crée d’abord ton profil.");
            return;
        }
        try {
            Intent picker = restore ? ProfileBackup.openDocument() : ProfileBackup.createDocument();
            startActivityForResult(picker, restore ? PROFILE_IMPORT : PROFILE_EXPORT);
        } catch (ActivityNotFoundException | SecurityException e) {
            backupNotice("Le sélecteur de fichiers n’est pas disponible.");
        }
    }

    @SuppressWarnings("deprecation")
    private void chooseFullBackup(boolean restore) {
        if (!ready || isDestroyed()) return;
        try {
            Intent picker = restore ? ProfileBackup.openDocument() : new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                    .putExtra(Intent.EXTRA_TITLE, "NutritionCoach-" + LocalDate.now() + ".json");
            startActivityForResult(picker, restore ? FULL_IMPORT : FULL_EXPORT);
        } catch (ActivityNotFoundException | SecurityException e) {
            backupNotice("Le sélecteur de fichiers n’est pas disponible.");
        }
    }

    private void handleFullBackup(int code, int result, Intent data) {
        if (isDestroyed() || result != RESULT_OK || data == null || data.getData() == null) return;
        Uri uri = data.getData();
        worker.execute(() -> {
            try {
                if (code == FULL_EXPORT) {
                    byte[] bytes = fullBackup.export(LocalDate.now());
                    try (java.io.OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                        if (out == null) throw new IOException();
                        out.write(bytes);
                    }
                    ui.post(() -> backupNotice("Sauvegarde complète enregistrée."));
                } else {
                    JSONObject checked;
                    try (InputStream in = getContentResolver().openInputStream(uri)) {
                        checked = FullBackup.read(in, LocalDate.now());
                    }
                    ui.post(() -> {
                        if (!isDestroyed()) new AlertDialog.Builder(this)
                                .setTitle("Importer la sauvegarde ?")
                                .setMessage("Les éléments manquants seront ajoutés. Tes saisies actuelles et ta clé API ne seront pas remplacées.")
                                .setNegativeButton("Annuler", null)
                                .setPositiveButton("Importer", (dialog, button) -> restoreFullBackup(checked)).show();
                    });
                }
            } catch (IOException | JSONException | RuntimeException e) {
                ui.post(() -> backupNotice(code == FULL_IMPORT ? "Fichier de sauvegarde non valide. Aucun changement."
                        : "La sauvegarde complète n’a pas pu être écrite."));
            }
        });
    }

    private void restoreFullBackup(JSONObject data) {
        worker.execute(() -> {
            boolean success;
            try { success = fullBackup.restore(data, LocalDate.now()); }
            catch (JSONException | RuntimeException e) { success = false; }
            boolean restored = success;
            ui.post(() -> {
                if (isDestroyed()) return;
                if (restored) web.evaluateJavascript("window.dispatchEvent(new Event('nutrition-full-restored'))", null);
                backupNotice(restored ? "Sauvegarde importée, sans remplacer tes saisies." : "Import impossible.");
            });
        });
    }

    private void backupNotice(String notice) {
        if (!isDestroyed()) Toast.makeText(this, notice, Toast.LENGTH_LONG).show();
    }

    private void handleProfileBackup(int code, int result, Intent data) {
        if (isDestroyed() || result != RESULT_OK || data == null || data.getData() == null) return;
        Uri uri = data.getData();
        worker.execute(() -> {
            try {
                if (code == PROFILE_EXPORT) {
                    try (java.io.OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                        if (out == null) throw new IOException();
                        profileBackup.exportTo(out, LocalDate.now());
                    }
                    ui.post(() -> backupNotice("Profil et objectif sauvegardés."));
                } else {
                    ProfileBackup.Snapshot snapshot;
                    try (InputStream in = getContentResolver().openInputStream(uri)) {
                        if (in == null) throw new IOException();
                        snapshot = profileBackup.read(in, LocalDate.now());
                    }
                    ui.post(() -> {
                        if (isDestroyed()) return;
                        if (profileBackup.hasProfile()) new AlertDialog.Builder(this)
                                .setTitle("Restaurer ce profil ?")
                                .setMessage("Le profil et l’objectif actuels seront remplacés. Tes repas, tes pesées et ta clé restent intacts.")
                                .setNegativeButton("Annuler", null)
                                .setPositiveButton("Restaurer", (dialog, button) -> restoreProfileBackup(snapshot))
                                .show();
                        else restoreProfileBackup(snapshot);
                    });
                }
            } catch (IOException | JSONException | RuntimeException e) {
                ui.post(() -> backupNotice(code == PROFILE_IMPORT
                        ? "Ce profil n’a pas pu être lu. Aucun changement effectué."
                        : "La sauvegarde n’a pas pu être écrite."));
            }
        });
    }

    private void restoreProfileBackup(ProfileBackup.Snapshot snapshot) {
        worker.execute(() -> {
            boolean restored;
            try { restored = profileBackup.restore(snapshot); }
            catch (JSONException | RuntimeException e) { restored = false; }
            final boolean success = restored;
            ui.post(() -> {
                if (isDestroyed()) return;
                if (success) web.evaluateJavascript("window.dispatchEvent(new Event('nutrition-profile-restored'))", null);
                backupNotice(success ? "Profil et objectif restaurés." : "Restauration impossible.");
            });
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == FULL_IMPORT || code == FULL_EXPORT) {
            handleFullBackup(code, result, data);
            return;
        }
        if (code == PROFILE_IMPORT || code == PROFILE_EXPORT) {
            handleProfileBackup(code, result, data);
            return;
        }
        if ((code != PICK_MEAL_PHOTO && code != CAPTURE_MEAL_PHOTO) || !pickingPhoto || isDestroyed()) return;
        pickingPhoto = false;
        int opening = photoOpening, request = photoRequest;
        if (code == CAPTURE_MEAL_PHOTO) {
            if (result != RESULT_OK || data == null) { sendMealPhoto(opening, request, "cancelled", null); return; }
            Object payload = data.getParcelableExtra("data");
            if (!(payload instanceof Bitmap)) { sendMealPhoto(opening, request, "error", null); return; }
            Bitmap image = (Bitmap) payload;
            worker.execute(() -> {
                String photo = null;
                try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    if (image.compress(Bitmap.CompressFormat.JPEG, 78, out)) {
                        photo = "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
                    }
                } catch (IOException | RuntimeException ignored) {
                    // Not a usable thumbnail from the device camera.
                } finally { image.recycle(); }
                String value = photo;
                ui.post(() -> sendMealPhoto(opening, request, value == null ? "error" : "ready", value));
            });
            return;
        }
        Uri uri = data == null ? null : data.getData();
        if (result != RESULT_OK || uri == null) {
            sendMealPhoto(opening, request, "cancelled", null);
            return;
        }
        worker.execute(() -> {
            String photo = null;
            try {
                photo = MealPhotoPicker.preview(getContentResolver(), uri);
            } catch (IOException | RuntimeException e) {
                // The chosen document may have become unavailable.
            }
            String value = photo;
            ui.post(() -> sendMealPhoto(opening, request, value == null ? "error" : "ready", value));
        });
    }

    private void sendMealPhoto(int opening, int request, String result, String photo) {
        if (isDestroyed() || !ready || opening != loadId) return;
        web.evaluateJavascript("window.dispatchEvent(new CustomEvent('nutrition-photo',{detail:{"
                + "request:" + request + ",status:" + JSONObject.quote(result)
                + ",photo:" + (photo == null ? "null" : JSONObject.quote(photo)) + "}}))", null);
    }

    private void readSteps(LocalDate day, boolean interactive) {
        if (isDestroyed() || stepsPermissionDay != null) return;
        int readId = ++stepsReadId;
        LocalDate today = LocalDate.now();
        if (day.isAfter(today) || day.isBefore(today.minusDays(29))) {
            publishSteps(day, "out-of-range", null, null);
            return;
        }
        if (Build.VERSION.SDK_INT < 34 || getSystemService(HealthConnectManager.class) == null) {
            publishSteps(day, "unavailable", null, null);
            return;
        }
        if (!hasStepsPermission()) {
            publishSteps(day, "denied", null, null);
            if (interactive) {
                stepsPermissionDay = day;
                requestPermissions(new String[]{StepsReader.PERMISSION}, STEPS_PERMISSION);
            }
            return;
        }

        StepsReader.read(getSystemService(HealthConnectManager.class), day, getMainExecutor(),
                (fit, nolatr, total, fitStatus, nolatrStatus, totalStatus) -> {
                    if (isDestroyed() || readId != stepsReadId) return;
                    if (!hasStepsPermission()) {
                        publishSteps(day, "denied", null, null);
                        return;
                    }
                    String result = "denied".equals(totalStatus) && "denied".equals(fitStatus)
                            && "denied".equals(nolatrStatus) ? "denied" : "done";
                    publishSteps(day, result, fit, nolatr, total, fitStatus, nolatrStatus, totalStatus);
                });
    }

    private boolean hasStepsPermission() {
        return checkSelfPermission(StepsReader.PERMISSION) == PackageManager.PERMISSION_GRANTED;
    }

    private void publishSteps(LocalDate day, String result, Long fit, Long nolatr) {
        publishSteps(day, result, fit, nolatr, null, "", "", "");
    }

    private void publishSteps(LocalDate day, String result, Long fit, Long nolatr, Long total,
                              String fitStatus, String nolatrStatus, String totalStatus) {
        String payload = "{\"day\":" + JSONObject.quote(day.toString())
                + ",\"status\":" + JSONObject.quote(result)
                + ",\"fit\":" + fit + ",\"nolatr\":" + nolatr + ",\"total\":" + total
                + ",\"fitStatus\":" + JSONObject.quote(fitStatus)
                + ",\"nolatrStatus\":" + JSONObject.quote(nolatrStatus)
                + ",\"totalStatus\":" + JSONObject.quote(totalStatus) + "}";
        web.evaluateJavascript("window.dispatchEvent(new CustomEvent('nutrition-steps', {detail:"
                + payload + "}))", null);
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(request, permissions, grants);
        if (request == STEPS_PERMISSION) {
            LocalDate day = stepsPermissionDay;
            stepsPermissionDay = null;
            if (day != null) readSteps(day, false);
            return;
        }
        if (request != WITHINGS_PERMISSION) return;
        requestingWithings = false;
        if (hasWeightPermission()) importWithings(false);
        else setWithingsStatus("denied");
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("typeof window.nutritionBack === 'function' && window.nutritionBack()",
                result -> {
                    if (!isDestroyed() && !"true".equals(result)) super.onBackPressed();
                });
    }

    @Override
    protected void onDestroy() {
        if (apiKeyDialog != null) apiKeyDialog.dismiss();
        ui.removeCallbacksAndMessages(null);
        worker.shutdownNow();
        web.removeJavascriptInterface("NutritionHost");
        web.destroy();
        super.onDestroy();
    }

    private final class Bridge {
        @JavascriptInterface public String state() {
            try {
                return journal.read();
            } catch (JSONException e) {
                return "{\"error\":true}";
            }
        }

        @JavascriptInterface public boolean saveProfile(String name, String sex, String cm, String kg) {
            try {
                return journal.saveProfile(name, sex, cm, kg);
            } catch (JSONException e) {
                return false;
            }
        }

        @JavascriptInterface public boolean saveProfileDetails(String payload) {
            try {
                return journal.saveProfileDetails(payload, LocalDate.now());
            } catch (JSONException e) {
                return false;
            }
        }

        @JavascriptInterface public boolean addEntry(String date, String meal, String name, String kcal) {
            try {
                synchronized (prefs) { return journal.addEntry(date, meal, name, kcal); }
            } catch (JSONException e) {
                return false;
            }
        }

        @JavascriptInterface public boolean deleteEntry(String id) {
            try {
                synchronized (prefs) { return journal.deleteEntry(id); }
            } catch (JSONException e) {
                return false;
            }
        }

        @JavascriptInterface public boolean saveGoal(String kcal) {
            synchronized (prefs) { return journal.saveGoal(kcal); }
        }

        @JavascriptInterface public void profileBackup(boolean restore) {
            ui.post(() -> chooseProfileBackup(restore));
        }

        @JavascriptInterface public void fullBackup(boolean restore) {
            ui.post(() -> chooseFullBackup(restore));
        }

        @JavascriptInterface public String personalFoods() {
            try { return personalCatalogue.read().toString(); } catch (JSONException e) { return "{}"; }
        }

        @JavascriptInterface public boolean rememberFoods(String json) {
            if (json == null || json.length() > 24000) return false;
            try { return personalCatalogue.remember(new JSONObject(json)); } catch (JSONException e) { return false; }
        }

        @JavascriptInterface public boolean hasApiKey() {
            return apiKey.configured();
        }

        @JavascriptInterface public void openApiKeySettings() {
            ui.post(MainActivity.this::openApiKeySettings);
        }

        @JavascriptInterface public boolean supportsMealAnalysis() {
            return personalAnalysisBuild();
        }

        @JavascriptInterface public void analyzeMeal(int request, String note, String photo) {
            ui.post(() -> MainActivity.this.analyzeDraft(request, note, photo));
        }

        @JavascriptInterface public void captureMealPhoto(int request) {
            ui.post(() -> launchMealCamera(request));
        }

        @JavascriptInterface public String photoMealsForDay(String day) {
            try { return photoMeals.day(day); } catch (JSONException e) { return "[]"; }
        }

        @JavascriptInterface public boolean savePhotoMeal(String id, String day, String time, String note, String photo) {
            synchronized (photoPrefs) {
                try { return photoMeals.save(id, day, time, note, photo); } catch (JSONException e) { return false; }
            }
        }

        @JavascriptInterface public boolean saveAnalyzedMeal(String id, String day, String time, String note,
                                                              String photo, String json) {
            if (!personalAnalysisBuild() || json == null || json.length() > 24000) return false;
            synchronized (photoPrefs) {
                try {
                    JSONObject nutrition = MealNutrition.normalize(new JSONObject(json));
                    return nutrition.getJSONArray("aliments").length() > 0
                            && photoMeals.save(id, day, time, note, photo, nutrition);
                } catch (JSONException e) { return false; }
            }
        }

        @JavascriptInterface public boolean deletePhotoMeal(String id) {
            synchronized (photoPrefs) {
                try { return photoMeals.remove(id); } catch (JSONException e) { return false; }
            }
        }

        @JavascriptInterface public void pickMealPhoto(int request) {
            ui.post(() -> openMealGallery(request));
        }

        @JavascriptInterface public String withingsInfo() {
            return "{\"available\":" + withingsSupported + ",\"status\":" + JSONObject.quote(withingsStatus)
                    + ",\"added\":" + withingsAdded + ",\"readCount\":" + withingsReadCount
                    + ",\"history\":" + withingsHistoryUsed + "}";
        }

        @JavascriptInterface public void importWithings() {
            ui.post(() -> MainActivity.this.importWithings(true));
        }

        @JavascriptInterface public void readSteps(String day, boolean interactive) {
            if (day == null || day.length() != 10) return;
            try {
                LocalDate date = LocalDate.parse(day);
                ui.post(() -> MainActivity.this.readSteps(date, interactive));
            } catch (DateTimeParseException ignored) {
                // The bridge only accepts ISO dates from the journal.
            }
        }

        @JavascriptInterface public void ready(int opening) {
            ui.post(() -> interfaceReady(opening));
        }

        @JavascriptInterface public String updateInfo() {
            return "{\"version\":" + version + ",\"status\":" + JSONObject.quote(status) + "}";
        }

        @JavascriptInterface public void checkUpdate() {
            ui.post(MainActivity.this::checkUpdate);
        }

        @JavascriptInterface public void applyUpdate() {
            ui.post(() -> {
                if (isDestroyed() || !"available".equals(status)) return;
                UiChannel.Package staged = channel.staged();
                if (staged != null && staged.version > version) openInterface(staged, true);
            });
        }
    }
}
