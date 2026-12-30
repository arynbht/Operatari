// Main imports this first thing, so the Rachetari userData is copied across
// (store/migrate) before anything reads repos.json or settings.json. Not under
// E2E, whose userData is a fresh temp folder.
import { app } from "electron";

import { copyRachetariUserData } from "./migrate";

if (process.env.OPERATARI_E2E !== "1")
  copyRachetariUserData(app.getPath("userData"));
