package com.rikashhub.app;

import android.content.Context;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.RadioGroup;
import android.widget.TextView;
import android.widget.Toast;
import androidx.appcompat.app.AppCompatActivity;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;

/** The small box the food widget opens over the home screen: which meal, and what was eaten or Nil. */
public class EntryActivity extends AppCompatActivity {

    /** How the website keeps a meal not eaten, whatever word you use for it. */
    private static final String NIL = "Nil";

    private TextView error;
    private Button save;
    private RadioGroup choices;
    private EditText amount;
    private EditText text;
    private CheckBox nil;
    /** The last thing sent and its number: sent again unchanged, the website saves it only once. */
    private String sent = "";
    private String requestId = "";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setContentView(R.layout.entry_food);
        getWindow().setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        error = findViewById(R.id.error);
        save = findViewById(R.id.save);
        choices = findViewById(R.id.choices);
        amount = findViewById(R.id.amount);
        text = findViewById(R.id.text);
        nil = findViewById(R.id.nil);

        if (state == null) choices.check(mealId(getIntent().getStringExtra("choice")));
        choices.setOnCheckedChangeListener((group, id) -> fill());
        nil.setOnCheckedChangeListener((view, on) -> showNil());
        save.setOnClickListener((view) -> save());
        findViewById(R.id.cancel).setOnClickListener((view) -> finish());
        TextView.OnEditorActionListener onDone = (view, action, event) -> {
            if (action != EditorInfo.IME_ACTION_DONE) return false;
            save();
            return true;
        };
        text.setOnEditorActionListener(onDone);
        amount.setOnEditorActionListener(onDone);
        text.requestFocus();

        fill();
        // The list kept on the phone shows at once; a newer one replaces it while you type.
        Widgets.refresh(getApplicationContext(), Widgets.FOOD, () -> {
            if (isDestroyed()) return;
            fill();
            if (Widgets.store(this).getBoolean("signedOut", false)) say(getString(R.string.sign_in));
        });
    }

    @Override
    protected void onRestoreInstanceState(Bundle state) {
        super.onRestoreInstanceState(state);
        showNil();
    }

    private static int mealId(String meal) {
        if ("LUNCH".equals(meal)) return R.id.lunch;
        if ("DINNER".equals(meal)) return R.id.dinner;
        return R.id.tiffin;
    }

    private String meal() {
        int id = choices.getCheckedRadioButtonId();
        if (id == R.id.lunch) return "LUNCH";
        if (id == R.id.dinner) return "DINNER";
        return "TIFFIN";
    }

    /** What was eaten lately at the chosen meal: one tap writes it in. */
    private void fill() {
        JSONObject options = Widgets.options(this, Widgets.FOOD);
        nil.setText(options.optString("nilLabel", getString(R.string.nil)));
        JSONObject recent = options.optJSONObject("recent");
        JSONArray notes = recent == null ? null : recent.optJSONArray(meal());
        ViewGroup row = findViewById(R.id.recent);
        row.removeAllViews();
        for (int i = 0; notes != null && i < notes.length(); i++) {
            String note = notes.optString(i);
            Button button = (Button) getLayoutInflater().inflate(R.layout.entry_recent, row, false);
            button.setText(note);
            button.setOnClickListener((view) -> {
                nil.setChecked(false);
                text.setText(note);
                text.setSelection(text.length());
            });
            row.addView(button);
        }
        findViewById(R.id.recent_scroll).setVisibility(row.getChildCount() > 0 ? View.VISIBLE : View.GONE);
    }

    /** With Nil ticked there is nothing to write; what was typed comes back when it is unticked. */
    private void showNil() {
        boolean eaten = !nil.isChecked();
        for (EditText field : new EditText[] { text, amount }) {
            field.setEnabled(eaten);
            field.setAlpha(eaten ? 1 : 0.4f);
        }
        say(null);
    }

    private void say(String message) {
        error.setText(message);
        error.setVisibility(message == null ? View.GONE : View.VISIBLE);
    }

    private void save() {
        if (!save.isEnabled()) return;
        say(null);
        String typed = amount.getText().toString().trim();
        String words = text.getText().toString().trim();
        if (nil.isChecked()) {
            words = NIL;
            typed = "";
        }
        if (words.isEmpty()) {
            say(getString(R.string.need_food));
            return;
        }
        JSONObject request = Widgets.question("save-food");
        Widgets.put(request, "meal", meal());
        Widgets.put(request, "notes", words);
        if (!typed.isEmpty()) Widgets.put(request, "amount", typed);
        if (!request.toString().equals(sent)) {
            sent = request.toString();
            requestId = UUID.randomUUID().toString();
        }
        Widgets.put(request, "requestId", requestId);

        busy(true);
        Context app = getApplicationContext();
        Widgets.save(app, Widgets.FOOD, request, nil.isChecked() ? nil.getText().toString() : words, (ok, message) -> {
            if (ok) Toast.makeText(app, message, Toast.LENGTH_SHORT).show();
            if (isDestroyed()) return;
            if (ok) {
                finish();
                return;
            }
            busy(false);
            say(message);
        });
    }

    private void busy(boolean on) {
        save.setEnabled(!on);
        save.setText(on ? R.string.saving : R.string.save);
        // A touch beside the box must not hide whether it was saved.
        setFinishOnTouchOutside(!on);
    }
}
