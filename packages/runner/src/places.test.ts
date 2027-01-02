import { join } from "node:path";
import { expect, it } from "vitest";

import { machineHome } from "./places.js";

it("keeps this machine's folder in the home folder, or where the variable says", () => {
  expect(machineHome({}, "/home/ann")).toBe(join("/home/ann", ".operatari"));
  expect(machineHome({ OPERATARI_HOME: "/new" }, "/home/ann")).toBe("/new");
});
