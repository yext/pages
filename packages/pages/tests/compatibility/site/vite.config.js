import { defineConfig } from "vite";
import yextSSG from "@yext/pages/vite-plugin";

export default defineConfig({ plugins: [yextSSG()] });
