package com.rikashhub.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.speech.tts.TextToSpeech;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowLooper;
import org.robolectric.shadows.ShadowTextToSpeech;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34, application = android.app.Application.class)
public class SpeakerTest {

    private static ShadowTextToSpeech shadow(TextToSpeech engine) {
        return Shadow.extract(engine);
    }

    @Test
    public void saysASentenceOnceTheVoicesAreLoadedAndTellsTheEnd() {
        Speaker speaker = new Speaker(RuntimeEnvironment.getApplication());
        List<Boolean> ends = new ArrayList<>();
        speaker.speak("The story began.", "", 1f, 1f, 1f, ends::add);
        TextToSpeech engine = ShadowTextToSpeech.getLastTextToSpeechInstance();
        shadow(engine).getOnInitListener().onInit(TextToSpeech.SUCCESS);
        ShadowLooper.idleMainLooper();
        assertEquals("The story began.", shadow(engine).getLastSpokenText());
        assertEquals(List.of(true), ends);
        speaker.hush();
        assertEquals("A sentence ends only once", List.of(true), ends);
        speaker.close();
    }

    @Test
    public void answersWhenThePhoneHasNoVoices() {
        Speaker speaker = new Speaker(RuntimeEnvironment.getApplication());
        List<Boolean> ends = new ArrayList<>();
        speaker.speak("Hello.", "", 1f, 1f, 1f, ends::add);
        shadow(ShadowTextToSpeech.getLastTextToSpeechInstance()).getOnInitListener().onInit(TextToSpeech.ERROR);
        assertEquals(List.of(false), ends);
    }

    @Test
    public void listsOnlyVoicesThatWorkWithoutTheInternet() {
        assertTrue(Speaker.usable(false, Set.of()));
        assertFalse(Speaker.usable(true, Set.of()));
        assertFalse(Speaker.usable(false, Set.of(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)));
    }
}
