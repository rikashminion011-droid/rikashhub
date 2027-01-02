package com.rikashhub.app;

import android.content.Context;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** The phone's own voices, for the Reading Lounge: the app's web view has none. Used on the main thread; `Done` may be told on another. */
class Speaker {

    interface Done {
        /** False when it was stopped or did not work. */
        void said(boolean whole);
    }

    private final Context app;
    private TextToSpeech engine;
    private boolean ready;
    private boolean failed;
    private final List<Runnable> waiting = new ArrayList<>();
    private int count;
    private String current;
    private Done done;

    Speaker(Context app) {
        this.app = app;
    }

    /** Runs `then` once the voices are loaded, or at once; `ready` tells whether there are any. */
    private void start(Runnable then) {
        if (ready) {
            then.run();
            return;
        }
        waiting.add(then);
        if (engine != null && !failed) return;
        failed = false;
        engine = new TextToSpeech(app, (status) -> {
            ready = status == TextToSpeech.SUCCESS;
            failed = !ready;
            if (ready) engine.setOnUtteranceProgressListener(progress);
            List<Runnable> all = new ArrayList<>(waiting);
            waiting.clear();
            for (Runnable r : all) r.run();
        });
    }

    private final UtteranceProgressListener progress = new UtteranceProgressListener() {
        @Override
        public void onStart(String id) {}

        @Override
        public void onDone(String id) {
            finish(id, true);
        }

        @Override
        public void onError(String id) {
            finish(id, false);
        }

        @Override
        public void onStop(String id, boolean interrupted) {
            finish(id, false);
        }
    };

    private void finish(String id, boolean whole) {
        Done told;
        synchronized (this) {
            if (id == null || !id.equals(current)) return;
            told = done;
            current = null;
            done = null;
        }
        if (told != null) told.said(whole);
    }

    interface Voices {
        void found(List<Voice> voices);
    }

    /** Voices that are on the phone: those that need the internet stop in the middle when it drops. */
    void voices(Voices to) {
        start(() -> {
            List<Voice> out = new ArrayList<>();
            Set<Voice> all = ready ? engine.getVoices() : null;
            if (all != null) for (Voice v : all) if (usable(v.isNetworkConnectionRequired(), v.getFeatures())) out.add(v);
            out.sort((a, b) -> a.getName().compareTo(b.getName()));
            to.found(out);
        });
    }

    static boolean usable(boolean needsInternet, Set<String> features) {
        return !needsInternet && (features == null || !features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED));
    }

    void speak(String text, String voice, float rate, float pitch, float volume, Done to) {
        start(() -> {
            if (!ready) {
                to.said(false);
                return;
            }
            hush();
            Voice chosen = null;
            Set<Voice> all = engine.getVoices();
            if (all != null) for (Voice v : all) if (v.getName().equals(voice)) chosen = v;
            if (chosen != null) engine.setVoice(chosen);
            else engine.setLanguage(new Locale("en", "IN"));
            engine.setSpeechRate(rate);
            engine.setPitch(pitch);
            Bundle how = new Bundle();
            how.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume);
            String id = "s" + ++count;
            synchronized (this) {
                current = id;
                done = to;
            }
            int most = TextToSpeech.getMaxSpeechInputLength();
            String said = text.length() > most ? text.substring(0, most) : text;
            if (engine.speak(said, TextToSpeech.QUEUE_FLUSH, how, id) != TextToSpeech.SUCCESS) finish(id, false);
        });
    }

    void hush() {
        String id;
        synchronized (this) {
            id = current;
        }
        if (ready) engine.stop();
        finish(id, false);
    }

    void close() {
        hush();
        if (engine != null) engine.shutdown();
        engine = null;
        ready = false;
    }
}
