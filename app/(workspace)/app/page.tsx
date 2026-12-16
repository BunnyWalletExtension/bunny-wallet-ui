import type { Metadata } from "next";
import { Portfolio } from "../../../components/portfolio";
import "./performance.css";

export const metadata: Metadata = {
  title: "Portfolio | BunnyWallet",
};

export default function Dashboard() {
  return <Portfolio />;
}
