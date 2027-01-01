import { Fragment } from "react";

export const WELCOME_TITLE = "🎯 WELCOME TO ODDSARENA AI!";
const site = "https://oddsarena.pro";

function formatLine(line) {
  if (line.startsWith("⚡ ") || line.startsWith("🤖 ")) return <strong className="text-white">{line}</strong>;
  if (line.startsWith("OddsArena AI — ")) return <em>{line}</em>;
  if (line === `🌐 ${site}`) return <>🌐 <a className="text-green underline" href={site}>{site}</a></>;
  return line;
}

export default function WelcomeMessage({ message }) {
  return (
    <span className="whitespace-pre-line">
      {message.split("\n").map((line, i) => (
        <Fragment key={i}>{i > 0 && "\n"}{formatLine(line)}</Fragment>
      ))}
    </span>
  );
}
