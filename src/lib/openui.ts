// Import the OpenUI React runtime only from here. Modules evaluate in import
// order, so the inspector flag is set before @openuidev/react-lang runs.
import "./openui-devtools";

export {
  createLibrary,
  defineComponent,
  Renderer,
} from "@openuidev/react-lang";
