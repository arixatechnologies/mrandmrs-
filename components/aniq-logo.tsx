import Image from "next/image";
import logo from "@/public/aniq-logo.png";

/** Use the supplied studio logo, independently of invoice header artwork. */
export function AniqLogo({ light = false }: { light?: boolean }) {
  return <span className={`aniq-logo${light ? " aniq-logo-light" : ""}`}><Image src={logo} alt="Aniq Studio" sizes="180px" loading="eager" /></span>;
}
