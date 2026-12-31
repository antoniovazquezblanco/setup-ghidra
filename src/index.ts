// SPDX-FileCopyrightText: 2026 Antonio Vázquez Blanco
// SPDX-License-Identifier: MIT

// The entry point of the action. The code that does the work lives in a module
// that does not run when it is imported, so that it can be tested.
import { run } from "./setup-ghidra.js";

run();
