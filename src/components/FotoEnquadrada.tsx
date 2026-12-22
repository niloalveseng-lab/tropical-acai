import Image from "next/image";
import { lerFoto } from "@/lib/foto";

/**
 * Foto que respeita o enquadramento escolhido no balcão: ponto central do recorte
 * ou foto inteira (sem cortar, com fundo desfocado da própria foto).
 */
export function FotoEnquadrada({ src, sizes, alt = "", className = "", priority }: { src: string; sizes: string; alt?: string; className?: string; priority?: boolean }) {
  const { src: url, enq } = lerFoto(src);
  if (!url) return null;
  if (enq.inteira) return (
    <>
      <Image src={url} alt="" aria-hidden fill sizes="64px" className="scale-110 object-cover opacity-60 blur-xl" />
      <Image src={url} alt={alt} fill sizes={sizes} priority={priority} className={`object-contain ${className}`} />
    </>
  );
  return <Image src={url} alt={alt} fill sizes={sizes} priority={priority} className={`object-cover ${className}`} style={{ objectPosition: `${enq.x}% ${enq.y}%` }} />;
}
