package com.rikashhub.app;

import android.content.Context;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.RadioGroup;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;
import androidx.appcompat.app.AppCompatActivity;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;

/** The small box a widget opens over the home screen: a payment (amount, reason, bank) or a meal (what was eaten). */
public class EntryActivity extends AppCompatActivity {

    private String kind;
    private TextView error;
    private Button save;
    private RadioGroup choices;
    private EditText amount;
    private EditText text;
    private Spinner bank;
    private final List<String> bankIds = new ArrayList<>();
    /** The last thing sent and its number: sent again unchanged, the website saves it only once. */
    private String sent = "";
    private String requestId = "";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        kind = Widgets.FOOD.equals(getIntent().getStringExtra("kind")) ? Widgets.FOOD : Widgets.PAYMENT;
        setContentView(isFood() ? R.layout.entry_food : R.layout.entry_payment);
        getWindow().setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        error = findViewById(R.id.error);
        save = findViewById(R.id.save);
        choices = findViewById(R.id.choices);
        amount = findViewById(R.id.amount);
        text = findViewById(R.id.text);
        bank = findViewById(R.id.bank);

        if (state == null) choices.check(choiceId(getIntent().getStringExtra("choice")));
        choices.setOnCheckedChangeListener((group, id) -> fillRecent());
        save.setOnClickListener((view) -> save());
        findViewById(R.id.cancel).setOnClickListener((view) -> finish());
        TextView.OnEditorActionListener onDone = (view, action, event) -> {
            if (action != EditorInfo.IME_ACTION_DONE) return false;
            save();
            return true;
        };
        text.setOnEditorActionListener(onDone);
        amount.setOnEditorActionListener(onDone);
        (isFood() ? text : amount).requestFocus();

        fill();
        // The list kept on the phone shows at once; a newer one replaces it while you type.
        Widgets.refresh(getApplicationContext(), kind, () -> {
            if (isDestroyed()) return;
            fill();
            if (Widgets.store(this).getBoolean("signedOut", false)) say(getString(R.string.sign_in));
        });
    }

    private boolean isFood() {
        return Widgets.FOOD.equals(kind);
    }

    private static int choiceId(String choice) {
        if ("CREDIT".equals(choice)) return R.id.credit;
        if ("TIFFIN".equals(choice)) return R.id.tiffin;
        if ("LUNCH".equals(choice)) return R.id.lunch;
        if ("DINNER".equals(choice)) return R.id.dinner;
        return R.id.debit;
    }

    private String choice() {
        int id = choices.getCheckedRadioButtonId();
        if (id == R.id.credit) return "CREDIT";
        if (id == R.id.tiffin) return "TIFFIN";
        if (id == R.id.lunch) return "LUNCH";
        if (id == R.id.dinner) return "DINNER";
        return "DEBIT";
    }

    private void fill() {
        if (isFood()) fillRecent();
        else fillBanks();
    }

    private void fillBanks() {
        JSONObject options = Widgets.options(this, kind);
        JSONArray banks = options.optJSONArray("banks");
        if (banks == null) return;
        int at = bank.getSelectedItemPosition();
        String chosen = at >= 0 && at < bankIds.size() ? bankIds.get(at) : options.optString("accountId");
        List<String> names = new ArrayList<>();
        bankIds.clear();
        for (int i = 0; i < banks.length(); i++) {
            JSONObject one = banks.optJSONObject(i);
            bankIds.add(one.optString("id"));
            names.add(one.optString("label"));
        }
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, names);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        bank.setAdapter(adapter);
        bank.setSelection(Math.max(0, bankIds.indexOf(chosen)));
    }

    /** What was eaten lately at the chosen meal: one tap writes it in. */
    private void fillRecent() {
        if (!isFood()) return;
        JSONObject recent = Widgets.options(this, kind).optJSONObject("recent");
        JSONArray notes = recent == null ? null : recent.optJSONArray(choice());
        ViewGroup row = findViewById(R.id.recent);
        row.removeAllViews();
        for (int i = 0; notes != null && i < notes.length(); i++) {
            String note = notes.optString(i);
            Button button = (Button) getLayoutInflater().inflate(R.layout.entry_recent, row, false);
            button.setText(note);
            button.setOnClickListener((view) -> {
                text.setText(note);
                text.setSelection(text.length());
            });
            row.addView(button);
        }
        findViewById(R.id.recent_scroll).setVisibility(row.getChildCount() > 0 ? View.VISIBLE : View.GONE);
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
        JSONObject request;
        String what;
        if (isFood()) {
            if (words.isEmpty()) {
                say(getString(R.string.need_food));
                return;
            }
            request = Widgets.question("save-food");
            Widgets.put(request, "meal", choice());
            Widgets.put(request, "notes", words);
            if (!typed.isEmpty()) Widgets.put(request, "amount", typed);
            what = words;
        } else {
            BigDecimal value;
            try {
                value = new BigDecimal(typed);
            } catch (NumberFormatException e) {
                value = BigDecimal.ZERO;
            }
            if (value.signum() <= 0) {
                say(getString(R.string.need_amount));
                return;
            }
            int at = bank.getSelectedItemPosition();
            if (at < 0 || at >= bankIds.size()) {
                say(getString(R.string.need_bank));
                return;
            }
            request = Widgets.question("save-payment");
            Widgets.put(request, "type", choice());
            Widgets.put(request, "amount", typed);
            Widgets.put(request, "reason", words);
            Widgets.put(request, "accountId", bankIds.get(at));
            String shown = Widgets.rupees(value.movePointRight(2).setScale(0, RoundingMode.HALF_UP).longValue());
            what = words.isEmpty() ? shown : words + " " + shown;
        }
        if (!request.toString().equals(sent)) {
            sent = request.toString();
            requestId = UUID.randomUUID().toString();
        }
        Widgets.put(request, "requestId", requestId);

        busy(true);
        Context app = getApplicationContext();
        Widgets.save(app, kind, request, what, (ok, message) -> {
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
