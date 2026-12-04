const yearEl = document.getElementById("year");
if (yearEl) {
  yearEl.textContent = String(new Date().getFullYear());
}

const button = document.getElementById("toggle-hours");
const hours = document.getElementById("hours");

if (button && hours) {
  button.addEventListener("click", () => {
    hours.hidden = !hours.hidden;
    button.textContent = hours.hidden ? "Show opening hours" : "Hide opening hours";
  });
}
