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
            <h4 className="uppercase tracking-[0.15em] text-foreground-subtle mb-3">Segueix-nos</h4>
            <div className="flex flex-wrap gap-3 mb-4">
              <a
                href="https://x.com/Menjometre"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/40 hover:bg-white/60 text-foreground-muted hover:text-primary transition-all text-sm font-medium"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
                @Menjometre
              </a>
              <a
                href="https://substack.com/@menjometre"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/40 hover:bg-white/60 text-foreground-muted hover:text-primary transition-all text-sm font-medium"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current"><path d="M22.539 8.242H1.46V5.406h21.08v2.836zM1.46 10.812V24L12 18.11 22.54 24V10.812H1.46zM22.54 0H1.46v2.836h21.08V0z"/></svg>
                Substack
              </a>
              <a
                href="https://t.me/+U-4ENDBSUfphNGQ0"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/40 hover:bg-white/60 text-foreground-muted hover:text-primary transition-all text-sm font-medium"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
                Telegram
              </a>
            </div>
            <h4 className="uppercase tracking-[0.15em] text-foreground-subtle mb-3 mt-4">Dades obertes</h4>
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
                  href="https://gitlab.com/menjometre/menjometre"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-primary transition-colors"
                >
                  Codi font (GitLab)
                </a>
              </li>
              <li>
                <a
                  href="https://gitlab.com/menjometre/menjometre-cli"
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
