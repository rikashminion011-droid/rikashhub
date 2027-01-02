package com.rikashhub.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.app.Activity;
import android.app.KeyguardManager;
import android.view.View;
import java.time.Duration;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowKeyguardManager;
import org.robolectric.shadows.ShadowSystemClock;

/** When the app and its pages are covered, and who may change that. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {29, 34})
public class AppLockTest {

    private Activity activity;
    private AppLock lock;
    private Consumer<Boolean> question;
    private int questions;
    private int backs;

    @Before
    public void open() {
        AppLock.forgetForTest();
        ShadowSystemClock.advanceBy(Duration.ofHours(2));
        activity = Robolectric.buildActivity(Activity.class).setup().get();
        secure(true);
        lock = fresh();
    }

    private AppLock fresh() {
        return new AppLock(activity, () -> backs++) {
            @Override
            void prompt(String title, Consumer<Boolean> done) {
                questions++;
                question = done;
            }
        };
    }

    private void secure(boolean on) {
        ((ShadowKeyguardManager) Shadow.extract(activity.getSystemService(KeyguardManager.class))).setIsDeviceSecure(on);
    }

    private void choose(boolean whole, int after, String... pages) {
        JSONArray list = new JSONArray();
        for (String page : pages) list.put(page);
        AppLock.store(activity).edit().putBoolean("whole", whole).putString("pages", list.toString()).putString("free", "[\"/quick-pay/settings\",\"/food\"]").putInt("after", after).commit();
    }

    private void enter() {
        lock.start();
        lock.resume();
    }

    private void leave() {
        lock.pause();
        lock.stop();
    }

    private void answer(boolean yes) {
        question.accept(yes);
    }

    @Test
    public void nothingIsCoveredUntilItIsChosen() {
        enter();
        lock.page("/diary");
        assertFalse(lock.isCovered());
        assertEquals(0, questions);
    }

    @Test
    public void theWholeAppOpensWithTheFingerAndLocksAgainWhenLeft() {
        choose(true, 0);
        enter();
        assertTrue(lock.isCovered());
        assertEquals(1, questions);
        answer(true);
        assertFalse(lock.isCovered());
        lock.page("/diary");
        assertEquals(1, questions);
        leave();
        enter();
        assertTrue(lock.isCovered());
        assertEquals(2, questions);
    }

    @Test
    public void aCancelledQuestionWaitsForTheButton() {
        choose(true, 0);
        enter();
        answer(false);
        lock.page("/debt");
        assertTrue(lock.isCovered());
        assertEquals(1, questions);
        activity.findViewById(R.id.unlock).performClick();
        assertEquals(2, questions);
        answer(true);
        assertFalse(lock.isCovered());
    }

    @Test
    public void onlyTheChosenPagesAskAndThePagesBelowThem() {
        choose(false, 0, "/debt", "/quick-pay");
        enter();
        lock.page("/dashboard");
        assertFalse(lock.isCovered());
        lock.page("/debt");
        assertTrue(lock.isCovered());
        activity.findViewById(R.id.back).performClick();
        assertEquals(1, backs);
        answer(true);
        lock.page("/debt/someone");
        assertFalse(lock.isCovered());
        lock.page("/debts");
        lock.page("/quick-pay/settings");
        assertFalse(lock.isCovered());
        lock.page("/quick-pay/transactions");
        assertTrue(lock.isCovered());
        assertEquals(2, questions);
        lock.page("/food");
        assertFalse(lock.isCovered());
    }

    @Test
    public void staysOpenForTheChosenTime() {
        choose(false, 60, "/diary");
        enter();
        lock.page("/diary");
        answer(true);
        lock.page("/food");
        ShadowSystemClock.advanceBy(Duration.ofSeconds(59));
        lock.page("/diary");
        assertFalse(lock.isCovered());
        leave();
        ShadowSystemClock.advanceBy(Duration.ofSeconds(60));
        enter();
        assertTrue(lock.isCovered());
    }

    @Test
    public void leavingWithoutUnlockingDoesNotOpenIt() {
        choose(true, 300);
        enter();
        answer(false);
        leave();
        enter();
        assertTrue(lock.isCovered());
        assertEquals(2, questions);
    }

    @Test
    public void onlyTheOwnerChangesTheLock() {
        choose(true, 0);
        enter();
        answer(true);
        boolean[] saved = { true };
        lock.change(false, new JSONArray(), new JSONArray(), 0, (yes) -> saved[0] = yes);
        answer(false);
        assertFalse(saved[0]);
        assertTrue(AppLock.store(activity).getBoolean("whole", false));
        lock.change(false, new JSONArray().put("/diary"), new JSONArray(), 60, (yes) -> saved[0] = yes);
        answer(true);
        assertTrue(saved[0]);
        assertFalse(AppLock.store(activity).getBoolean("whole", true));
        assertEquals("/diary", AppLock.list(activity, "pages").optString(0));
        assertFalse(lock.isCovered());
    }

    @Test
    public void aPhoneWhoseScreenLockWasRemovedIsNotShutForEver() {
        choose(true, 0);
        secure(false);
        enter();
        assertFalse(lock.isCovered());
        assertEquals(0, questions);
    }

    @Test
    public void theCoverHidesThePageFromScreenReaders() {
        activity.setContentView(new android.widget.FrameLayout(activity));
        choose(true, 0);
        enter();
        View page = ((android.view.ViewGroup) activity.findViewById(android.R.id.content)).getChildAt(0);
        assertEquals(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS, page.getImportantForAccessibility());
        answer(true);
        assertEquals(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO, page.getImportantForAccessibility());
    }
}
