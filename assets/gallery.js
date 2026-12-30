const shot = document.querySelector("#shot")
const state = {
  screen: "home",
  device: matchMedia("(max-width:760px)").matches ? "mobile" : "desktop",
  theme: "light",
}
function render() {
  for (const key of Object.keys(state)) {
    for (const button of document.querySelectorAll("[data-" + key + "]")) {
      button.setAttribute("aria-pressed", String(button.dataset[key] === state[key]))
    }
  }
  const selected = document.querySelector('#views button[aria-pressed="true"]')
  document.querySelector("#desc").textContent = selected.dataset.description
  shot.alt = selected.lastChild.textContent
  shot.classList.toggle("mobile", state.device === "mobile")
  const file = [document.documentElement.lang, state.theme, state.screen, state.device].join("-")
  shot.src = "../assets/screens/" + file + ".png"
  document.querySelector("#zoom").href = shot.src
}
for (const key of Object.keys(state)) {
  for (const button of document.querySelectorAll("[data-" + key + "]")) {
    button.addEventListener("click", () => {
      state[key] = button.dataset[key]
      render()
    })
  }
}
render()
