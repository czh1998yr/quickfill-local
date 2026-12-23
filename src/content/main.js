function isVisible(element) {
  return element.offsetParent !== null;
}

function findPasswordField() {
  const fields = Array.from(
    document.querySelectorAll(
      "input[type='password'], input[autocomplete='new-password'], input[id*='password' i], input[name*='password' i]"
    )
  );
  return fields.find(isVisible) || fields[0] || null;
}

function findUsernameField(passwordField) {
  const form = passwordField.form;
  if (form) {
    const inputs = Array.from(
      form.querySelectorAll(
        "input[type='text'], input[type='email'], input:not([type])"
      )
    );
    const likely = inputs.find((input) => {
      const haystack =
        `${input.name} ${input.id} ${input.placeholder}`.toLowerCase();
      return /user|email|login|account/.test(haystack);
    });
    if (likely) return likely;
    if (inputs.length) return inputs[0];
  }
  const previous = passwordField
    .closest("form")
    ?.querySelector("input[type='text'], input[type='email']");
  return previous || null;
}

function setNativeValue(input, value) {
  const proto = Object.getPrototypeOf(input);
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  if (descriptor?.set) {
    descriptor.set.call(input, value);
  } else {
    input.value = value;
  }
}

function setInputValue(input, value) {
  input.focus();
  setNativeValue(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "fill") return;
  const payload = message.payload || {};
  const passwordField = findPasswordField();

  if (!passwordField) {
    sendResponse({ ok: false, reason: "未找到密码输入框" });
    return;
  }

  const usernameField = findUsernameField(passwordField);
  if (usernameField && payload.username) {
    setInputValue(usernameField, payload.username);
  }
  if (payload.password) {
    setInputValue(passwordField, payload.password);
  }

  sendResponse({ ok: true });
});
