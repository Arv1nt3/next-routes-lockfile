import type { NextAdapter } from "next";
import adapter from "next-routes-lockfile/adapter";

// Next.js takes the adapter of the package where it takes any adapter.
export const typed: NextAdapter = adapter;
