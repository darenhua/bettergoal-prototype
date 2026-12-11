import { addPunch, punchCount } from "./punch-model.mjs";

const ns = "http://www.w3.org/2000/svg";
const marks = document.querySelector("#punches");
const count = document.querySelector("#punch-count");
let punches = [];
let requests = 0;

document.querySelector("#request").addEventListener("click", () => {
  punches = addPunch(punches, ++requests);
  count.textContent = punchCount(punches);
  marks.replaceChildren(...punches.map(({ number, x, y }) => {
    const mark = document.createElementNS(ns, "circle");
    mark.setAttribute("cx", String(x));
    mark.setAttribute("cy", String(y));
    mark.setAttribute("r", "5");
    mark.setAttribute("fill", "#584629");
    const title = document.createElementNS(ns, "title");
    title.textContent = "Punch " + number + " at (" + x + ", " + y + ")";
    mark.append(title);
    return mark;
  }));
});
