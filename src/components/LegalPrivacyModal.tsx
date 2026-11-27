import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  Cookie,
  Scale,
  MapPin,
  Download,
  Trash2,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';

export type LegalTab = 'privacy' | 'cookies' | 'terms';

interface LegalPrivacyModalProps {
  isOpen: boolean;
  initialTab?: LegalTab;
  onClose: () => void;
  onOpenSettings?: () => void;
}

export const LegalPrivacyModal: React.FC<LegalPrivacyModalProps> = ({
  isOpen,
  initialTab = 'privacy',
  onClose,
  onOpenSettings,
}) => {
  const [activeTab, setActiveTab] = useState<LegalTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-zinc-900 border border-zinc-700/80 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3 bg-zinc-950/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="legal-modal-title"
                className="text-base sm:text-lg font-extrabold text-zinc-100 truncate"
              >
                Privacy, Cookies &amp; Voorwaarden
              </h2>
              <p className="text-[11px] text-zinc-400">
                EU AVG (GDPR) · Nederlandse Telecommunicatiewet · Nederlandse Alcoholwet (NIX18)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
            aria-label="Sluiten"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-zinc-800/80 flex items-center gap-2 overflow-x-auto bg-zinc-900/90">
          <button
            type="button"
            onClick={() => setActiveTab('privacy')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'privacy'
                ? 'bg-amber-500 text-zinc-950'
                : 'bg-zinc-950 text-zinc-400 border border-zinc-800 hover:text-zinc-200'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Privacyverklaring (AVG)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cookies')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'cookies'
                ? 'bg-amber-500 text-zinc-950'
                : 'bg-zinc-950 text-zinc-400 border border-zinc-800 hover:text-zinc-200'
            }`}
          >
            <Cookie className="w-3.5 h-3.5" />
            Cookies &amp; Opslag
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('terms')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'terms'
                ? 'bg-amber-500 text-zinc-950'
                : 'bg-zinc-950 text-zinc-400 border border-zinc-800 hover:text-zinc-200'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            Voorwaarden &amp; NIX18
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
          {activeTab === 'privacy' && (
            <>
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-200 text-xs leading-relaxed">
                <strong className="block text-emerald-300 mb-1">
                  Jouw bierlogboek is van jou — geen advertenties, geen verkoop van data
                </strong>
                Cervisium verwerkt uitsluitend de gegevens die nodig zijn om jouw persoonlijke
                logboek, foto&apos;s, kroegentochten en vriendenkoppelingen te laten werken, in lijn
                met de Europese Algemene Verordening Gegevensbescherming (AVG / GDPR).
              </div>

              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-zinc-100">
                  1. Welke gegevens verwerken wij?
                </h3>
                <ul className="list-disc pl-5 space-y-1 text-zinc-300">
                  <li>
                    <strong className="text-zinc-100">Accountgegevens:</strong> weergavenaam,
                    e-mailadres en optionele profielfoto (bij registratie of Google-login).
                  </li>
                  <li>
                    <strong className="text-zinc-100">Eigen logboekgegevens:</strong> door jou
                    ingevoerde bieren, proefnotities, cijfers, categorieën, bierglazen, geüploade
                    foto&apos;s en opgeslagen kroegentochten.
                  </li>
                  <li>
                    <strong className="text-zinc-100">Vrienden &amp; gedeelde routes:</strong>{' '}
                    vriendenkoppelingen die je zelf maakt via QR-code of uitnodigingslink en
                    kroegentocht-uitnodigingen die je zelf verstuurt of accepteert.
                  </li>
                  <li>
                    <strong className="text-zinc-100">Locatie (uitsluitend optioneel):</strong> je
                    GPS-locatie wordt alleen opgevraagd wanneer je zelf op &ldquo;In de buurt&rdquo;
                    klikt en wordt niet opgeslagen op onze servers.
                  </li>
                </ul>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-zinc-100">
                  2. Rechtsgrond &amp; doel (art. 6 AVG)
                </h3>
                <p>
                  Wij verwerken deze gegevens op basis van de <strong>uitvoering van de overeenkomst</strong>{' '}
                  (art. 6 lid 1 sub b AVG) om jouw account en logboek beschikbaar te maken. Voor
                  optionele functies zoals browser-geolocatie geldt jouw uitdrukkelijke{' '}
                  <strong>toestemming</strong> (art. 6 lid 1 sub a AVG), die je op elk moment in je
                  browser kunt intrekken.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-zinc-100 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-amber-400" />
                  3. Open-source kaartdiensten &amp; geen web-scraping
                </h3>
                <p>
                  Cervisium gebruikt <strong>geen geautomatiseerde web-scrapers</strong> op websites
                  van derden. Voor interactieve kaarten, wandelroutes en straatbeeld maken wij
                  uitsluitend gebruik van officiële open-data API&apos;s onder open licenties:
                  OpenStreetMap (Nominatim, Overpass, OSRM onder ODbL), Panoramax, KartaView en
                  Wikimedia Commons (CC-licenties). Externe actie-links openen direct de officiële
                  website van de betreffende kroeg of brouwerij.
                </p>
              </section>

              <section className="space-y-2">
                <h3 className="text-sm font-bold text-zinc-100">
                  4. Bewaartermijn &amp; jouw AVG-rechten
                </h3>
                <p>
                  We bewaren je gegevens niet langer dan je account actief is. Op grond van de AVG
                  heb je recht op inzage, rectificatie, gegevensoverdraagbaarheid (dataportabiliteit)
                  en verwijdering (&ldquo;recht op vergetelheid&rdquo;):
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex items-start gap-2.5">
                    <Download className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <strong className="text-zinc-100 block">Export (Dataportabiliteit)</strong>
                      Download op elk moment al je bieren, notities en foto&apos;s als JSON in{' '}
                      <em>Instellingen</em>.
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex items-start gap-2.5">
                    <Trash2 className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <strong className="text-zinc-100 block">Account verwijderen</strong>
                      Wis je volledige account en alle opgeslagen gegevens direct en definitief via{' '}
                      <em>Instellingen</em>.
                    </div>
                  </div>
                </div>
                <p className="text-xs text-zinc-400 pt-1">
                  Heb je een klacht over de verwerking van persoonsgegevens? Je hebt altijd het recht
                  een klacht in te dienen bij de{' '}
                  <a
                    href="https://www.autoriteitpersoonsgegevens.nl"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-amber-400 hover:underline inline-flex items-center gap-1"
                  >
                    Autoriteit Persoonsgegevens
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  .
                </p>
              </section>
            </>
          )}

          {activeTab === 'cookies' && (
            <>
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-100 text-xs leading-relaxed">
                <strong className="block text-amber-300 mb-1">
                  Alleen strikt noodzakelijke, functionele cookies &amp; lokale opslag
                </strong>
                Conform artikel 11.7a van de Nederlandse Telecommunicatiewet en de Europese
                ePrivacy-richtlijn plaatst Cervisium <strong>geen</strong> trackingcookies,
                advertentiecookies of commerciële analytics van derden.
              </div>

              <div className="rounded-xl border border-zinc-800 overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-800">
                    <tr>
                      <th className="px-3.5 py-2.5 font-bold">Naam / Type</th>
                      <th className="px-3.5 py-2.5 font-bold">Doel</th>
                      <th className="px-3.5 py-2.5 font-bold">Categorie</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/80 bg-zinc-900/50">
                    <tr>
                      <td className="px-3.5 py-2.5 font-mono text-zinc-200">Sessiecookie (HttpOnly)</td>
                      <td className="px-3.5 py-2.5 text-zinc-300">
                        Houdt je veilig ingelogd op je eigen account (met SameSite-bescherming).
                      </td>
                      <td className="px-3.5 py-2.5 text-emerald-400 font-semibold">Functioneel</td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2.5 font-mono text-zinc-200">cervisium_nix18_verified</td>
                      <td className="px-3.5 py-2.5 text-zinc-300">
                        Onthoudt je 18+ leeftijdsbevestiging (NIX18) zodat je deze niet steeds opnieuw
                        hoeft in te vullen.
                      </td>
                      <td className="px-3.5 py-2.5 text-emerald-400 font-semibold">Functioneel</td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2.5 font-mono text-zinc-200">Lokale app-voorkeuren</td>
                      <td className="px-3.5 py-2.5 text-zinc-300">
                        Bewaart je gekozen thema (licht/donker), taalinstelling en snelle offline
                        cache op jouw apparaat.
                      </td>
                      <td className="px-3.5 py-2.5 text-emerald-400 font-semibold">Functioneel</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <p className="text-xs text-zinc-400">
                Je kunt opgeslagen cookies en lokale browseropslag op elk moment wissen via de
                instellingen van je browser of door uit te loggen en je gegevens te verwijderen in
                Instellingen.
              </p>
            </>
          )}

          {activeTab === 'terms' && (
            <>
              <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3">
                <div className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-rose-500/40 text-rose-300 font-black text-xs shrink-0">
                  NIX18
                </div>
                <div className="text-xs text-rose-100 leading-relaxed">
                  <strong className="block text-rose-300 mb-0.5">
                    Geen 18, geen alcohol — Nederlandse Alcoholwet
                  </strong>
                  Cervisium is uitsluitend bestemd voor gebruikers van <strong>18 jaar en ouder</strong>.
                  Geniet, maar drink met mate. Cervisium verkoopt geen alcoholhoudende dranken en
                  richt zich niet op minderjarigen.
                </div>
              </div>

              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-zinc-100">1. Gebruik van het logboek</h3>
                <p>
                  Cervisium is een persoonlijk digitaal notitieboek voor speciaalbier, bierglazen en
                  kroegentochten. Je bent zelf verantwoordelijk voor de teksten en foto&apos;s die je
                  in je eigen account opslaat en met vrienden deelt.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-zinc-100 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  2. Bier Counter &amp; verkeersveiligheid
                </h3>
                <p>
                  De schatting van standaardglazen en afbraaktijd in de Bier Counter is puur
                  informatief en vormt nadrukkelijk <strong>geen medisch of juridisch advies</strong>.
                  De werkelijke afbraak van alcohol verschilt per persoon. Vertrouw nooit op een
                  schatting in een app om te bepalen of je veilig aan het verkeer kunt deelnemen:
                  <strong> drink niet als je nog moet rijden (BOB)</strong>.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-zinc-100">
                  3. Kroeg-acties &amp; externe links
                </h3>
                <p>
                  Vermelde kroeg- en brouwerijacties zijn een samengesteld overzicht met directe
                  links naar de officiële pagina van de aanbieder. Controleer altijd ter plaatse of
                  op de website van de aanbieder de actuele beschikbaarheid en voorwaarden.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-zinc-100">4. Toepasselijk recht</h3>
                <p>
                  Op het gebruik van Cervisium is Nederlands recht en de geldende Europese
                  regelgeving van toepassing.
                </p>
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-zinc-800 bg-zinc-950/80 flex items-center justify-between gap-3">
          {onOpenSettings ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="text-xs font-bold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
            >
              Naar Instellingen (Export / Account verwijderen) →
            </button>
          ) : (
            <span className="text-[11px] font-mono text-zinc-500">NIX18 · 18+ · EU AVG</span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold transition-colors cursor-pointer"
          >
            Begrepen
          </button>
        </div>
      </div>
    </div>
  );
};
