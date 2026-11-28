// This is the Supabase Auth account granted staff access by supabase-staff.sql.
const THEFOX_STAFF_EMAIL = "staff@thefox.al";

function connectStaffDashboard({ onOpen, onClose }) {
  const auth = window.thefoxSupabase?.auth;
  const gate = document.querySelector("#adminGate");
  const form = document.querySelector("#gateForm");
  const message = document.querySelector("#gateMessage");
  const submit = form.querySelector("button[type=submit]");
  const signOut = document.querySelector("#staffSignOut");
  let open = false;

  function updateAccess(session) {
    const allowed = session?.user?.app_metadata?.thefox_staff === true;
    if (allowed === open) return;
    open = allowed;
    gate.hidden = open;
    document.body.classList.toggle("locked", !open);
    document.querySelectorAll(".protected-content").forEach((element) => { element.hidden = !open; });
    if (open) {
      form.reset();
      message.textContent = "";
      onOpen();
    } else {
      onClose();
    }
  }

  if (!auth) {
    message.textContent = "Staff sign-in is unavailable. Reload the page to try again.";
    return;
  }

  auth.onAuthStateChange((event, session) => {
    // Dashboard requests run after the auth client releases its session lock.
    setTimeout(() => {
      updateAccess(session);
      if (event === "INITIAL_SESSION") submit.disabled = false;
    }, 0);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const fields = new FormData(form);
    submit.disabled = true;
    message.textContent = "";
    try {
      const { data, error } = await auth.signInWithPassword({
        email: THEFOX_STAFF_EMAIL,
        password: fields.get("password"),
      });
      if (error) throw error;
      if (data.user?.app_metadata?.thefox_staff !== true) {
        await auth.signOut({ scope: "local" });
        message.textContent = "This account does not have staff access.";
      }
    } catch (error) {
      message.textContent = error.code === "invalid_credentials"
        ? "Incorrect password. Try again."
        : "Could not sign in. Please try again.";
    } finally {
      submit.disabled = false;
    }
  });

  signOut.addEventListener("click", async () => {
    const { error } = await auth.signOut({ scope: "local" });
    if (error) {
      document.querySelector("#ordersFeedback, #menuMessage").textContent = "Could not sign out. Please try again.";
    }
  });
}
