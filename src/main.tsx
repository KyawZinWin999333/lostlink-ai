import { createRoot } from "react-dom/client";
import "@fontsource-variable/dm-sans";
const App = (
  await (import.meta.env.MODE === "desk"
    ? import("./desk/DeskApp")
    : import("./App"))
).default;

createRoot(document.getElementById("root")!).render(<App />);
