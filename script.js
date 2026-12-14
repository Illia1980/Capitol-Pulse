const form = document.getElementById("auth-form");
    const usernameField = document.getElementById("username");
    const passwordField = document.getElementById("password");
    const passwordHelp = document.getElementById("password-help");
    const submitButton = document.getElementById("submit-button");
    const statusBox = document.getElementById("status");
    const title = document.getElementById("form-title");
    const intro = document.getElementById("form-intro");
    let mode = "login";
    let supabaseClient = null;

    function showStatus(message, isError) {
      statusBox.textContent = message;
      statusBox.classList.add("is-visible");
      statusBox.classList.toggle("is-error", Boolean(isError));
    }
    function setMode(nextMode) {
      mode = nextMode;
      document.querySelectorAll(".mode-button").forEach(function (button) {
        button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
      });
      const creating = mode === "signup";
      title.textContent = creating ? "Join the register." : "Welcome back.";
      intro.textContent = creating ? "Choose a username for your place in the Capitol." : "Use your Capitol username and password to enter.";
      submitButton.innerHTML = creating ? 'Create your Capitol pass <span aria-hidden="true">↗</span>' : 'Enter the members’ hall <span aria-hidden="true">↗</span>';
      passwordField.autocomplete = creating ? "new-password" : "current-password";
      passwordHelp.textContent = creating ? "Use at least 8 characters. Keep it private." : "At least 8 characters.";
      statusBox.classList.remove("is-visible");
    }
    document.querySelectorAll(".mode-button").forEach(function (button) {
      button.addEventListener("click", function () { setMode(button.dataset.mode); });
    });
    document.getElementById("toggle-password").addEventListener("click", function () {
      const show = passwordField.type === "password";
      passwordField.type = show ? "text" : "password";
      this.textContent = show ? "Hide" : "Show";
      this.setAttribute("aria-label", show ? "Hide password" : "Show password");
      this.setAttribute("aria-pressed", String(show));
    });

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      statusBox.classList.remove("is-visible");
      const username = usernameField.value.trim().toLowerCase();
      const password = passwordField.value;
      if (!/^[a-z0-9._-]{3,24}$/.test(username)) {
        showStatus("Choose a username with 3–24 letters, numbers, dots, dashes, or underscores.", true);
        usernameField.focus();
        return;
      }
      if (password.length < 8 || new TextEncoder().encode(password).length > 72) {
        showStatus("Your password must be at least 8 characters and at most 72 bytes.", true);
        passwordField.focus();
        return;
      }
      if (!window.CAPITOL_PULSE_SUPABASE?.url || !window.CAPITOL_PULSE_SUPABASE?.publishableKey) {
        showStatus("Supabase is not connected yet. Add the project URL and publishable key in supabase-config.js, then deploy the username-auth function. See SETUP.md.", true);
        return;
      }
      const action = mode;
      submitButton.disabled = true;
      submitButton.textContent = mode === "signup" ? "Creating your pass…" : "Opening the members’ hall…";
      try {
        if (!supabaseClient) {
          const sdk = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm");
          supabaseClient = sdk.createClient(window.CAPITOL_PULSE_SUPABASE.url, window.CAPITOL_PULSE_SUPABASE.publishableKey, {
            auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
          });
        }
        const { data, error } = await supabaseClient.functions.invoke("username-auth", {
          body: { action: action, username: username, password: password }
        });
        if (error) {
          let message = "That username and password could not be accepted.";
          try { const details = await error.context.json(); if (details.error) message = details.error; } catch (_) {}
          throw new Error(message);
        }
        if (!data?.session?.access_token || !data?.session?.refresh_token) throw new Error("The sign-in service did not return a session. Please try again.");
        const { error: sessionError } = await supabaseClient.auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
        if (sessionError) throw sessionError;
        showStatus("Welcome, " + username + ". Your Capitol pass is active. Opening the registry…", false);
        window.setTimeout(function () { window.location.assign("capitol.html"); }, 700);
      } catch (error) {
        showStatus(error?.message || "The sign-in service could not be reached. Please try again.", true);
      } finally {
        submitButton.disabled = false;
        submitButton.innerHTML = mode === "signup" ? 'Create your Capitol pass <span aria-hidden="true">↗</span>' : 'Enter the members’ hall <span aria-hidden="true">↗</span>';
      }
    });

    document.querySelectorAll(".mode-button").forEach(function (button) {
      button.addEventListener("keydown", function (event) {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          const targetMode = mode === "login" ? "signup" : "login";
          setMode(targetMode);
          document.querySelector('[data-mode="' + targetMode + '"]').focus();
        }
      });
    });
