const emailLink = document.getElementById("office-email");
const hoursEl = document.getElementById("office-hours");

if (emailLink && hoursEl) {
  fetch("http://localhost:3000/api/contact")
    .then((response) => response.json())
    .then((data) => {
      emailLink.textContent = data.email;
      emailLink.href = "mailto:" + data.email;
      hoursEl.textContent = data.hours;
    })
    .catch(() => {
      hoursEl.textContent = "Opening hours are not available right now.";
    });
}
//# sourceMappingURL=app.js.map
