package ch.nutritioncoach;

import android.health.connect.AggregateRecordsRequest;
import android.health.connect.AggregateRecordsResponse;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.DataOrigin;
import android.health.connect.datatypes.StepsRecord;
import android.os.OutcomeReceiver;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.concurrent.Executor;
import java.util.function.Consumer;

final class StepsReader {
    static final String PERMISSION = "android.permission.health.READ_STEPS";
    private static final String FIT = "com.google.android.apps.fitness";
    private static final String NOLATR = "com.nolatr.ring";

    interface Result {
        void accept(Long fit, Long nolatr, Long total, String fitStatus, String nolatrStatus, String totalStatus);
    }

    static void read(HealthConnectManager manager, LocalDate day, Executor executor,
                     Result success) {
        ZoneId zone = ZoneId.systemDefault();
        TimeInstantRangeFilter range = new TimeInstantRangeFilter.Builder()
                .setStartTime(day.atStartOfDay(zone).toInstant())
                .setEndTime(day.plusDays(1).atStartOfDay(zone).toInstant()).build();
        readSource(manager, range, FIT, executor, (fit, fitStatus) ->
                readSource(manager, range, NOLATR, executor, (nolatr, nolatrStatus) ->
                        readSource(manager, range, null, executor, (total, totalStatus) ->
                                success.accept(fit, nolatr, total, fitStatus, nolatrStatus, totalStatus))));
    }

    private interface SourceResult {
        void accept(Long value, String status);
    }

    private static void readSource(HealthConnectManager manager, TimeInstantRangeFilter range,
                                   String source, Executor executor, SourceResult callback) {
        aggregate(manager, range, source, executor,
                value -> callback.accept(value, value == null ? "empty" : "done"),
                status -> callback.accept(null, status));
    }

    private static void aggregate(HealthConnectManager manager, TimeInstantRangeFilter range,
                                  String source, Executor executor, Consumer<Long> success,
                                  Consumer<String> failure) {
        try {
            AggregateRecordsRequest.Builder<Long> request = new AggregateRecordsRequest.Builder<Long>(range)
                    .addAggregationType(StepsRecord.STEPS_COUNT_TOTAL);
            // The unfiltered aggregate uses Android's source priorities and avoids counting overlaps twice.
            if (source != null) request.addDataOriginsFilter(new DataOrigin.Builder().setPackageName(source).build());
            manager.aggregate(request.build(), executor, new OutcomeReceiver<
                    AggregateRecordsResponse<Long>, HealthConnectException>() {
                @Override public void onResult(AggregateRecordsResponse<Long> response) {
                    // An empty result must stay distinct from a reported count of zero.
                    Long count = response.get(StepsRecord.STEPS_COUNT_TOTAL);
                    success.accept(count == null || (source != null
                            && response.getDataOrigins(StepsRecord.STEPS_COUNT_TOTAL).isEmpty())
                            ? null : count);
                }

                @Override public void onError(HealthConnectException error) {
                    failure.accept(error.getErrorCode() == HealthConnectException.ERROR_SECURITY
                            ? "denied" : "error");
                }
            });
        } catch (SecurityException e) {
            failure.accept("denied");
        } catch (IllegalArgumentException | IllegalStateException e) {
            failure.accept("error");
        }
    }
}
