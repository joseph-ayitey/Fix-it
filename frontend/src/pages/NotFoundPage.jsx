import { Link } from "react-router-dom";
import { t } from "../i18n/index.js";

export default function NotFoundPage() {
  return (
    <>
      <h1>{t("common.notFoundTitle")}</h1>
      <p>
        <Link to="/">{t("common.notFoundHome")}</Link>
      </p>
    </>
  );
}
