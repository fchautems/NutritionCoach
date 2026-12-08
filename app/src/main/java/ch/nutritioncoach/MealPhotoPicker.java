package ch.nutritioncoach;

import android.content.ContentResolver;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

final class MealPhotoPicker {
    private static final int EDGE = 480;

    private MealPhotoPicker() {}

    static Intent photos() {
        return new Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*");
    }

    static Intent documents() {
        return new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
    }

    static String preview(ContentResolver resolver, Uri uri) throws IOException {
        if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) {
            throw new IOException("Unsupported image URI");
        }
        Bitmap bitmap;
        if (Build.VERSION.SDK_INT >= 28) {
            bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, uri),
                    (decoder, info, source) -> {
                        int w = info.getSize().getWidth(), h = info.getSize().getHeight();
                        double scale = Math.min(1d, EDGE / (double) Math.max(w, h));
                        decoder.setTargetSize(Math.max(1, (int) Math.round(w * scale)),
                                Math.max(1, (int) Math.round(h * scale)));
                        decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                    });
        } else {
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inJustDecodeBounds = true;
            try (InputStream input = resolver.openInputStream(uri)) {
                BitmapFactory.decodeStream(input, null, options);
            }
            int max = Math.max(options.outWidth, options.outHeight);
            if (max < 1) throw new IOException("Invalid image");
            options.inSampleSize = 1;
            while (max / options.inSampleSize > EDGE) options.inSampleSize *= 2;
            options.inJustDecodeBounds = false;
            try (InputStream input = resolver.openInputStream(uri)) {
                bitmap = BitmapFactory.decodeStream(input, null, options);
            }
        }
        if (bitmap == null) throw new IOException("Invalid image");
        try (ByteArrayOutputStream jpeg = new ByteArrayOutputStream()) {
            if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 78, jpeg)) {
                throw new IOException("Image conversion failed");
            }
            return "data:image/jpeg;base64," + Base64.encodeToString(jpeg.toByteArray(), Base64.NO_WRAP);
        } finally {
            bitmap.recycle();
        }
    }
}
