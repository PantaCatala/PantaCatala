import Link from "next/link";

export function Footer() {
  return (
    <footer className="mt-auto px-4 sm:px-6 lg:px-8 pb-6">
      <div className="max-w-7xl mx-auto glass p-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-xs">
          <div>
            <h3 className="text-sm font-heading mb-2">Menjòmetre</h3>
            <p className="text-foreground-muted leading-relaxed">
              Observatori independent de subvencions i contractes públics a Catalunya.
              Dades obertes, codi obert, zero cookies. La majoria de subvencions són legítimes
              i necessàries — l&apos;objectiu és millorar la transparència i la fiscalització.
            </p>
            <p className="text-foreground-subtle mt-2 flex flex-wrap items-center gap-2">
              <img src="/segellfosc-icon.webp" alt="Segell Fosc" className="w-4 h-4 inline-block" />
              Aquesta web ha estat creada al 100% amb IA a instrucció de{" "}
              <a href="https://segellfosc.com" target="_blank" rel="noopener noreferrer" className="text-foreground-muted hover:text-primary transition-colors font-semibold">Segell Fosc</a>
              {" "}&mdash; &ldquo;Vanitas delenda est&rdquo;
            </p>
          </div>
          <div>
            <h4 className="uppercase tracking-[0.15em] text-foreground-subtle mb-3">Navegació</h4>
            <ul className="space-y-1.5 text-foreground-muted">
              <li>
                <Link href="/subvencions" className="hover:text-primary transition-colors">
                  Subvencions
                </Link>
              </li>
              <li>
                <Link href="/contractes" className="hover:text-primary transition-colors">
                  Contractes
                </Link>
              </li>
              <li>
                <Link href="/metodologia" className="hover:text-primary transition-colors">
                  Metodologia
                </Link>
              </li>
              <li>
                <Link href="/suggeriments" className="hover:text-primary transition-colors">
                  Suggeriments
                </Link>
              </li>
              <li>
                <Link href="/avis-legal" className="hover:text-primary transition-colors">
                  Avís legal
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="uppercase tracking-[0.15em] text-foreground-subtle mb-3">Dades i social</h4>
            <ul className="space-y-1.5 text-foreground-muted">
              <li>
                <a
                  href="https://raisc.cat"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-primary transition-colors"
                >
                  Font: RAISC (Registre d&apos;Ajuts i Subvencions de Catalunya)
                </a>
              </li>
              <li>
                <a
                  href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Contractaci-p-blica-de-la-Generalitat-de-Cataluny/ybgg-dgi6"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-primary transition-colors"
                >
                  Font: Dades Obertes de Catalunya (Contractació Pública)
                </a>
              </li>
              <li>
                <a
                  href="https://www.infosubvenciones.es/bdnstrans/GE/es/index"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-primary transition-colors"
                >
                  Font: BDNS (Base de Datos Nacional de Subvenciones)
                </a>
              </li>
              <li>
                <a
                  href="https://github.com/segellfoscIA/menjometre"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-primary transition-colors"
                >
                  Codi font (GitHub)
                </a>
              </li>
              <li>
                <a
                  href="https://github.com/segellfoscIA/menjometre-cli"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-primary transition-colors"
                >
                  CLI per desenvolupadors
                </a>
              </li>
            </ul>
          </div>
        </div>
        <div className="mt-8 pt-6 border-t border-white/30 text-xs text-foreground-subtle leading-relaxed">
          <p>
            <strong className="uppercase tracking-[0.1em]">Avís legal:</strong> Menjòmetre és un observatori independent
            que analitza dades públiques sobre subvencions i contractació pública a Catalunya.
            Un score alt reflecteix patrons estadístics de concentració o recurrència — no és un judici de valor sobre cap entitat.
            La inclusió al rànquing és el resultat d&apos;un càlcul automàtic sobre dades obertes.
            L&apos;objectiu del portal és millorar la transparència i la fiscalització de la despesa pública finançada pels contribuents.
            Les dades provenen del RAISC, BDNS i Dades Obertes de Catalunya, i poden contenir errors, duplicats o omissions.
            Consulta l&apos;<Link href="/avis-legal" className="text-foreground-muted hover:text-primary underline underline-offset-2">avís legal complet</Link>.
          </p>
        </div>
        <div className="mt-4 text-xs text-foreground-subtle leading-relaxed">
          <p>
            Inspirats en la feina de Gerard Giménez Adsuar amb{" "}
            <a href="https://contractes.cat" target="_blank" rel="noopener noreferrer" className="text-foreground-muted hover:text-primary underline underline-offset-2">contractes.cat</a>
            {" "}i{" "}
            <a href="https://subvencions.cat" target="_blank" rel="noopener noreferrer" className="text-foreground-muted hover:text-primary underline underline-offset-2">subvencions.cat</a>
            , que han fet accessible la informació pública a tothom.
            Menjòmetre construeix sobre aquesta base afegint una capa d&apos;anàlisi de patrons.
          </p>
        </div>
      </div>
    </footer>
  );
}
