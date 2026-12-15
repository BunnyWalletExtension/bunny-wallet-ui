import type { Metadata } from "next";
import { Website } from "../../../components/website";
import "./performance.css";

export const metadata: Metadata = {
  title: "Portfolio | BunnyWallet",
};

export default function Dashboard() {
  return <Website />;
}
