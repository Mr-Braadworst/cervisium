import {
  ActivePubCrawlState,
  PubCrawl,
  PubCrawlInvite,
  PubCrawlRouteData,
  PubCrawlStop,
  PubDeal,
  StreetViewResponse,
} from '../types';
import { buildServerAuthHeaders } from './storage';

const PUB_CRAWLS_STORAGE_PREFIX = 'cervisium_pub_crawls_v1_';
const ACTIVE_PUB_CRAWL_STORAGE_PREFIX = 'cervisium_active_pub_crawl_v1_';

export type PubCrawlTheme = 'speciaalbier' | 'bruin' | 'mix';

interface CuratedPubStop {
  pubName: string;
  address: string;
  city: string;
  specialty: string;
  recommendedBeer: string;
  themeTag: 'speciaalbier' | 'bruin' | 'mix';
  lat?: number;
  lng?: number;
}

const CURATED_PUBS_BY_CITY: Record<string, CuratedPubStop[]> = {
  utrecht: [
    {
      pubName: 'Kafé België',
      address: 'Oudegracht 196, Utrecht',
      city: 'Utrecht',
      specialty: 'Iconisch biercafé aan de Oudegracht met meer dan 200 speciaalbieren',
      recommendedBeer: 'Belgische Tripel of Geuze van de wisseltap',
      themeTag: 'speciaalbier',
      lat: 52.0888,
      lng: 5.1211,
    },
    {
      pubName: 'Olivier Belgian Beer Café',
      address: 'Achter Clarenburg 6A, Utrecht',
      city: 'Utrecht',
      specialty: 'Gevestigd in een voormalige schuilkerk met hoog plafond en Belgische klassiekers',
      recommendedBeer: 'La Chouffe of St. Bernardus Abt 12',
      themeTag: 'speciaalbier',
      lat: 52.0908,
      lng: 5.1152,
    },
    {
      pubName: 'De Drie Dorstige Herten',
      address: 'Lange Nieuwstraat 47, Utrecht',
      city: 'Utrecht',
      specialty: 'Intiem en huiskamerachtig proeflokaal met bijzondere Nederlandse en buitenlandse bieren',
      recommendedBeer: 'Lokaal gebrouwen Craft IPA of Barrel Aged Stout',
      themeTag: 'speciaalbier',
      lat: 52.0871,
      lng: 5.1243,
    },
    {
      pubName: 'Brouwerij Maximus Proeflokaal',
      address: 'Pratumplaats 2A, Utrecht',
      city: 'Utrecht',
      specialty: 'Utrechtse brouwerij met koperen brouwketels en zonnig terras',
      recommendedBeer: 'Maximus Pandora of Brutus',
      themeTag: 'speciaalbier',
      lat: 52.0825,
      lng: 5.0598,
    },
    {
      pubName: 'Café Derat',
      address: 'Lange Smeestraat 7, Utrecht',
      city: 'Utrecht',
      specialty: 'Authentiek bruin speciaalbiercafé zonder muziek, puur gericht op gezelligheid en goed bier',
      recommendedBeer: 'Donkere Trappist of Saison',
      themeTag: 'bruin',
      lat: 52.0863,
      lng: 5.1218,
    },
    {
      pubName: 'Taphuys Utrecht',
      address: 'Mariaplaats 11, Utrecht',
      city: 'Utrecht',
      specialty: 'Zelf tientallen speciaalbieren tappen van de tapwand midden op de Mariaplaats',
      recommendedBeer: 'Proefglas van de tapwand',
      themeTag: 'mix',
      lat: 52.0897,
      lng: 5.1165,
    },
    {
      pubName: 'Taplokaal Gist',
      address: 'Helling 9, Utrecht',
      city: 'Utrecht',
      specialty: 'Sfeervol craft beer lokaal bij Rotsoord met 20 wisseltaps van eigenzinnige brouwers',
      recommendedBeer: 'Wisselende Craft IPA of Sour van de tap',
      themeTag: 'speciaalbier',
      lat: 52.0785,
      lng: 5.1204,
    },
    {
      pubName: 'Bierverteller / Brouwerij Oproer',
      address: 'Beyaertdreef 5, Utrecht',
      city: 'Utrecht',
      specialty: 'Eigenzinnige Utrechtse craft brouwerij met grote taproom en gewaagde IPA’s',
      recommendedBeer: 'Oproer Ruigpoot of Imperial Stout',
      themeTag: 'speciaalbier',
      lat: 52.1097,
      lng: 5.1168,
    },
    {
      pubName: 'Café Voortuin',
      address: 'Voorstraat 6, Utrecht',
      city: 'Utrecht',
      specialty: 'Levendige stamkroeg aan de Voorstraat met gezellig terras en lekkere bieren op tap',
      recommendedBeer: 'Weizen of Belgisch Blond van de tap',
      themeTag: 'mix',
      lat: 52.0938,
      lng: 5.1219,
    },
    {
      pubName: 'Café De Zakkendrager',
      address: 'Zakkendragerssteeg 26, Utrecht',
      city: 'Utrecht',
      specialty: 'Sfeervol verborgen hofjescafé met serre en uitgebreide bierkaart',
      recommendedBeer: 'La Trappe Isid’or of Seizoensbock',
      themeTag: 'bruin',
      lat: 52.0921,
      lng: 5.1181,
    },
    {
      pubName: 'De Kromme Haring',
      address: 'Europalaan 2C, Utrecht',
      city: 'Utrecht',
      specialty: 'Microbrouwerij en taproom met eigenzinnige moderne bierstijlen',
      recommendedBeer: 'Kromme Haring Octopus of Saison',
      themeTag: 'speciaalbier',
      lat: 52.0704,
      lng: 5.1149,
    },
  ],
  amsterdam: [
    {
      pubName: 'In de Wildeman',
      address: 'Kolksteeg 3, Amsterdam',
      city: 'Amsterdam',
      specialty: 'Historisch proeflokaal in een voormalige distilleerderij met 18 wisseltaps',
      recommendedBeer: 'Ambachtelijke Cask Ale of Nederlandse IPA',
      themeTag: 'speciaalbier',
      lat: 52.3762,
      lng: 4.8952,
    },
    {
      pubName: 'Proeflokaal Arendsnest',
      address: 'Herengracht 90, Amsterdam',
      city: 'Amsterdam',
      specialty: 'Uitsluitend Nederlandse speciaalbieren van meer dan 50 Nederlandse brouwerijen',
      recommendedBeer: 'Nederlandse Imperial Stout of Tripel van het vat',
      themeTag: 'speciaalbier',
      lat: 52.3765,
      lng: 4.8891,
    },
    {
      pubName: "Brouwerij 't IJ",
      address: 'Funenkade 7, Amsterdam',
      city: 'Amsterdam',
      specialty: 'Beroemd proeflokaal direct naast molen De Gooyer',
      recommendedBeer: 'IJwit of Zatte Tripel',
      themeTag: 'speciaalbier',
      lat: 52.3667,
      lng: 4.9264,
    },
    {
      pubName: 'Biercafé Gollem (Raamsteeg)',
      address: 'Raamsteeg 4, Amsterdam',
      city: 'Amsterdam',
      specialty: 'Het oudste speciaalbiercafé van Amsterdam met legendarische bierkaart',
      recommendedBeer: 'Belgische Trappist of Gollem Precious IPA',
      themeTag: 'bruin',
      lat: 52.3694,
      lng: 4.8887,
    },
    {
      pubName: "Café 't Smalle",
      address: 'Egelantiersgracht 12, Amsterdam',
      city: 'Amsterdam',
      specialty: 'Monumentaal bruin café uit 1786 in het hart van de Jordaan',
      recommendedBeer: 'Affligem Blond of Texels Skuumkoppe',
      themeTag: 'bruin',
      lat: 52.3768,
      lng: 4.8832,
    },
    {
      pubName: 'Foeders',
      address: 'Van Woustraat 110, Amsterdam',
      city: 'Amsterdam',
      specialty: 'Paradijs voor liefhebbers van Lambiek, Geuze en houtgerijpte bieren',
      recommendedBeer: 'Cantillon, 3 Fonteinen of Farmhouse Saison',
      themeTag: 'speciaalbier',
      lat: 52.3545,
      lng: 4.9016,
    },
    {
      pubName: 'Brouwerij Troost Westergas',
      address: 'Pazzanistraat 25-27, Amsterdam',
      city: 'Amsterdam',
      specialty: 'Stadsbrouwerij in een oude gasfabriek op het Westergasterrein',
      recommendedBeer: 'Troost Weizen of New England IPA',
      themeTag: 'speciaalbier',
      lat: 52.3863,
      lng: 4.8726,
    },
    {
      pubName: 'Café Hoppe',
      address: 'Spui 18-20, Amsterdam',
      city: 'Amsterdam',
      specialty: 'Wereldberoemd bruin proeflokaal aan het Spui sinds 1670',
      recommendedBeer: 'Vers getapt pilsener of Belgisch abdijbier',
      themeTag: 'bruin',
      lat: 52.3687,
      lng: 4.8895,
    },
    {
      pubName: 'BeerTemple',
      address: 'Nieuwezijds Voorburgwal 250, Amsterdam',
      city: 'Amsterdam',
      specialty: 'Amerikaans en internationaal craft beer café met 35+ tapkranen',
      recommendedBeer: 'Double IPA of Barrel Aged Imperial Stout',
      themeTag: 'speciaalbier',
      lat: 52.3717,
      lng: 4.8902,
    },
    {
      pubName: 'Café Belgique',
      address: 'Gravenstraat 2, Amsterdam',
      city: 'Amsterdam',
      specialty: 'Piepklein maar legendarisch Belgisch biercafé vlakbij de Dam',
      recommendedBeer: 'Rochefort 8 of Delirium Tremens',
      themeTag: 'bruin',
      lat: 52.3741,
      lng: 4.8925,
    },
    {
      pubName: 'Oedipus Taproom',
      address: 'Gedempt Hamerkanaal 85, Amsterdam',
      city: 'Amsterdam',
      specialty: 'Kleurrijke craft brouwerij in Amsterdam-Noord met creatieve tapbieren',
      recommendedBeer: 'Oedipus Mannenliefde of Thai Thai',
      themeTag: 'mix',
      lat: 52.3853,
      lng: 4.9225,
    },
  ],
  rotterdam: [
    {
      pubName: 'Locus Publicus',
      address: 'Oostzeedijk 364, Rotterdam',
      city: 'Rotterdam',
      specialty: 'Rotterdams instituut met meer dan 200 bieren op fles en 14 kranen',
      recommendedBeer: 'Zware Belgische Klassieker of Wisseltap',
      themeTag: 'speciaalbier',
      lat: 51.9221,
      lng: 4.5048,
    },
    {
      pubName: 'Kaapse Brouwers (Fenixeder)',
      address: 'Nico Koomanskade 1025, Rotterdam',
      city: 'Rotterdam',
      specialty: 'Stoere Rotterdamse craft beer taproom met uitzicht over het water',
      recommendedBeer: 'Kaapse Carrie of Kaapse Karel',
      themeTag: 'speciaalbier',
      lat: 51.9019,
      lng: 4.4865,
    },
    {
      pubName: 'Proeflokaal Reijngoud',
      address: 'Schiedamse Vest 148, Rotterdam',
      city: 'Rotterdam',
      specialty: 'Groot terras op de hoek van de Witte de Withstraat met 20 tapkranen',
      recommendedBeer: 'Noordt Blond of Hazy New England IPA',
      themeTag: 'mix',
      lat: 51.9154,
      lng: 4.4774,
    },
    {
      pubName: 'Melief Bender',
      address: 'Oude Binnenweg 134, Rotterdam',
      city: 'Rotterdam',
      specialty: 'Het oudste en gezelligste bruine café van Rotterdam (sinds 1876)',
      recommendedBeer: 'Speciaalbier van de tap met Rotterdamse bitterballen',
      themeTag: 'bruin',
      lat: 51.9178,
      lng: 4.4732,
    },
    {
      pubName: 'Bierboutique',
      address: 'Witte de Withstraat 49A, Rotterdam',
      city: 'Rotterdam',
      specialty: 'Levende huiskamersfeer op de populairste uitgaansstraat van Rotterdam',
      recommendedBeer: 'Belgische Tripel of Rotterdamse Craft Pale Ale',
      themeTag: 'mix',
      lat: 51.9157,
      lng: 4.4765,
    },
    {
      pubName: 'Brouwerij Noordt Taproom',
      address: 'Zaagmolenkade 46, Rotterdam',
      city: 'Rotterdam',
      specialty: 'Rotterdamse stadsbrouwerij aan de Rotte met no-nonsense tapbieren',
      recommendedBeer: 'Noordt Blond of Noordt Singel',
      themeTag: 'speciaalbier',
      lat: 51.9316,
      lng: 4.4827,
    },
    {
      pubName: 'Café De Witte Aap',
      address: 'Witte de Withstraat 78, Rotterdam',
      city: 'Rotterdam',
      specialty: 'Bekroonde kroeg op de Witte de With met levendige sfeer tot laat',
      recommendedBeer: 'Wisseltap of frisse Pale Ale',
      themeTag: 'mix',
      lat: 51.9152,
      lng: 4.4754,
    },
    {
      pubName: 'Café Boudewijn',
      address: 'Nieuwe Binnenweg 53A, Rotterdam',
      city: 'Rotterdam',
      specialty: 'Belgisch biercafé met indrukwekkende collectie trappisten en abdijbieren',
      recommendedBeer: 'Orval of Westmalle Tripel',
      themeTag: 'bruin',
      lat: 51.9163,
      lng: 4.4694,
    },
    {
      pubName: 'Stadsbrouwerij De Pelgrim',
      address: 'Aelbrechtskolk 12, Rotterdam',
      city: 'Rotterdam',
      specialty: 'Historische brouwerij aan de schilderachtige kolk van Delfshaven',
      recommendedBeer: 'Pelgrim Armada of Mayflower Tripel',
      themeTag: 'bruin',
      lat: 51.9081,
      lng: 4.4487,
    },
  ],
  'den haag': [
    {
      pubName: 'Huppel The Pub',
      address: "Oude Molstraat 21, Den Haag",
      city: 'Den Haag',
      specialty: 'Knus en legendarisch Haags speciaalbiercafé in het Hofkwartier',
      recommendedBeer: 'Wisselende Craft Tap of Schotse Ale',
      themeTag: 'speciaalbier',
      lat: 52.0785,
      lng: 4.3072,
    },
    {
      pubName: 'Kompaan Binnenhaven',
      address: 'Torenstraat 49, Den Haag',
      city: 'Den Haag',
      specialty: 'Stadsbar van de Haagse brouwerij Kompaan met 20 taps',
      recommendedBeer: 'Kompaan Bondgenoot of Bloedbroeder',
      themeTag: 'speciaalbier',
      lat: 52.0781,
      lng: 4.3054,
    },
    {
      pubName: 'De Paas',
      address: 'Dunne Bierkade 16A, Den Haag',
      city: 'Den Haag',
      specialty: 'Monumentaal biercafé met terrasboot aan de historische Dunne Bierkade',
      recommendedBeer: 'Belgisch Abdijbier of Weizen',
      themeTag: 'bruin',
      lat: 52.0736,
      lng: 4.3182,
    },
    {
      pubName: "Café 't Neutje",
      address: 'Plein 22, Den Haag',
      city: 'Den Haag',
      specialty: 'Levendige kroeg aan het Plein met groot terras en ruime speciaalbierkaart',
      recommendedBeer: 'La Chouffe of Karmeliet van de tap',
      themeTag: 'mix',
      lat: 52.0797,
      lng: 4.3161,
    },
    {
      pubName: 'De Oude Mol',
      address: 'Oude Molstraat 61, Den Haag',
      city: 'Den Haag',
      specialty: 'Authentiek Haags bruin café in het pittoreske Hofkwartier',
      recommendedBeer: 'Belgisch Dubbel of Haags Blond',
      themeTag: 'bruin',
      lat: 52.0792,
      lng: 4.3065,
    },
    {
      pubName: 'Fiddler',
      address: 'Riviervismarkt 1, Den Haag',
      city: 'Den Haag',
      specialty: 'Klassieke pub met grote selectie Britse ales en speciaalbieren van tap',
      recommendedBeer: 'Real Ale of Irish Stout',
      themeTag: 'mix',
      lat: 52.0772,
      lng: 4.3078,
    },
    {
      pubName: 'Biercafé De Gekke Geit',
      address: 'Lutherse Burgwal 5, Den Haag',
      city: 'Den Haag',
      specialty: 'Kleurrijk, eigenzinnig biercafé met bordspellen en verrassende taps',
      recommendedBeer: 'Nederlandse Craft IPA van de tap',
      themeTag: 'speciaalbier',
      lat: 52.0764,
      lng: 4.3081,
    },
  ],
  haarlem: [
    {
      pubName: 'Jopenkerk Haarlem',
      address: 'Gedempte Voldersgracht 2, Haarlem',
      city: 'Haarlem',
      specialty: 'Stadsbrouwerij en grand café midden in een voormalige kerk',
      recommendedBeer: 'Jopen Mooie Nel IPA of Hoppenbier',
      themeTag: 'speciaalbier',
      lat: 52.3812,
      lng: 4.6298,
    },
    {
      pubName: 'Proeflokaal In den Uiver',
      address: 'Riviervismarkt 13, Haarlem',
      city: 'Haarlem',
      specialty: 'Authentiek monumentaal proeflokaal naast de Grote Kerk',
      recommendedBeer: 'Nederlandse wisseltap of donker seizoensbier',
      themeTag: 'bruin',
      lat: 52.3816,
      lng: 4.6378,
    },
    {
      pubName: 'Bierlokaal De Uiltje Bar',
      address: 'Zijlstraat 18, Haarlem',
      city: 'Haarlem',
      specialty: 'Eigenzinnige craft beer bar van Uiltje Brewing met 30 tapkranen',
      recommendedBeer: 'Uiltje Bird of Prey IPA of vers blikbier',
      themeTag: 'speciaalbier',
      lat: 52.3821,
      lng: 4.6327,
    },
    {
      pubName: 'Café Brussel',
      address: 'Lange Wijngaardstraat 16, Haarlem',
      city: 'Haarlem',
      specialty: 'Gezellige Belgische bierkroeg met meer dan 100 bieren op de kaart',
      recommendedBeer: 'Gouden Carolus Classic of Orval',
      themeTag: 'bruin',
      lat: 52.3806,
      lng: 4.6339,
    },
    {
      pubName: 'Proeflokaal De Blauwe Druif',
      address: 'Lange Veerstraat 4, Haarlem',
      city: 'Haarlem',
      specialty: 'Gezellig Haarlems speciaalbiercafé met veel lokale wisseltaps',
      recommendedBeer: 'Haarlemse Craft Ale of Bockbier',
      themeTag: 'bruin',
      lat: 52.3809,
      lng: 4.6386,
    },
    {
      pubName: 'Café Lokaal',
      address: 'Koningsstraat 42, Haarlem',
      city: 'Haarlem',
      specialty: 'Knusse buurtkroeg met liefde voor kleine Nederlandse brouwers',
      recommendedBeer: 'Lokale Pale Ale of Blond',
      themeTag: 'mix',
      lat: 52.3818,
      lng: 4.6347,
    },
    {
      pubName: 'Café Studio',
      address: 'Grote Markt 25, Haarlem',
      city: 'Haarlem',
      specialty: 'Levendig Haarlems café aan de Grote Markt met fijne tapbieren en groot terras',
      recommendedBeer: 'Jopen Jacobus RPA of Weizen',
      themeTag: 'mix',
      lat: 52.3815,
      lng: 4.6366,
    },
  ],
  breda: [
    {
      pubName: 'Biercafé De Beyerd',
      address: 'Boschstraat 26, Breda',
      city: 'Breda',
      specialty: 'Familiebedrijf sinds 1938 met eigen stadsbrouwerij De Drie Hoefijzers',
      recommendedBeer: 'Drie Hoefijzers Klassiek van de tap',
      themeTag: 'speciaalbier',
      lat: 51.5903,
      lng: 4.7804,
    },
    {
      pubName: 'Dok 19',
      address: 'Houtmarkt 19, Breda',
      city: 'Breda',
      specialty: 'Sfeervol bruin speciaalbiercafé met tientallen bijzondere bieren',
      recommendedBeer: 'Brabantse Quadrupel of Hazy IPA',
      themeTag: 'bruin',
      lat: 51.5867,
      lng: 4.7772,
    },
    {
      pubName: 'Frontaal Little Bar / Taproom',
      address: 'Liniestraat 31, Breda',
      city: 'Breda',
      specialty: 'Bredase craft beer trots met vooruitstrevende bieren van de tap',
      recommendedBeer: 'Frontaal Juice Punch of Rhodesian',
      themeTag: 'speciaalbier',
      lat: 51.5936,
      lng: 4.7918,
    },
    {
      pubName: 'Zeezicht Breda',
      address: 'Grote Markt 16, Breda',
      city: 'Breda',
      specialty: 'Gezelligste terras en bruine kroeg midden op de Grote Markt van Breda',
      recommendedBeer: 'Speciaalbier van het seizoen op de Grote Markt',
      themeTag: 'mix',
      lat: 51.5887,
      lng: 4.7762,
    },
    {
      pubName: 'Café Lievense',
      address: 'Grote Markt 28, Breda',
      city: 'Breda',
      specialty: 'Authentieke Bredase kroeg met gezellige sfeer en veel bieren op fles',
      recommendedBeer: 'La Trappe Quadrupel of Tripel',
      themeTag: 'bruin',
      lat: 51.5884,
      lng: 4.7766,
    },
    {
      pubName: 'De Boterhal',
      address: 'Grote Markt 19, Breda',
      city: 'Breda',
      specialty: 'Sfeervolle gastro- en bierbar met internationale wisseltaps en borrelplanken',
      recommendedBeer: 'Wisselende IPA of Belgische Tripel',
      themeTag: 'mix',
      lat: 51.5891,
      lng: 4.7761,
    },
    {
      pubName: 'Café Sam Sam',
      address: 'Grote Markt 34, Breda',
      city: 'Breda',
      specialty: 'Bourgondisch café waar het altijd gezellig druk is aan de bar',
      recommendedBeer: 'Brabants speciaalbier van de tap',
      themeTag: 'mix',
      lat: 51.5881,
      lng: 4.7768,
    },
  ],
  eindhoven: [
    {
      pubName: 'Stadsbrouwerij Eindhoven (100 Watt)',
      address: 'Bleekweg 1M, Eindhoven',
      city: 'Eindhoven',
      specialty: 'Bekroonde Eindhovense stadsbrouwerij aan het kanaal met proeflokaal',
      recommendedBeer: '100 Watt Witte Dame of Stoere Kerel',
      themeTag: 'speciaalbier',
      lat: 51.4366,
      lng: 5.4859,
    },
    {
      pubName: 'Van Moll Brewpub',
      address: 'Keizersgracht 16A, Eindhoven',
      city: 'Eindhoven',
      specialty: 'Craft beer hotspot in Eindhoven met eigen brouwerij en topbieren van over de hele wereld',
      recommendedBeer: 'Van Moll Wanderlust of Toewijding',
      themeTag: 'speciaalbier',
      lat: 51.4375,
      lng: 5.4754,
    },
    {
      pubName: 'Drinkers Pub',
      address: 'Kerkstraat 11, Eindhoven',
      city: 'Eindhoven',
      specialty: 'Een van de grootste speciaalbiercollecties van Zuid-Nederland',
      recommendedBeer: 'Bijzondere wisseltap of gerijpte Imperial Stout',
      themeTag: 'speciaalbier',
      lat: 51.4378,
      lng: 5.4793,
    },
    {
      pubName: 'Café Wilhelmina',
      address: 'Wilhelminaplein 6, Eindhoven',
      city: 'Eindhoven',
      specialty: 'Authentiek bruin muziek- en biercafé aan het gezellige Wilhelminaplein',
      recommendedBeer: 'La Trappe Tripel of Eindhovens speciaalbier',
      themeTag: 'bruin',
      lat: 51.4371,
      lng: 5.4718,
    },
    {
      pubName: 'Bierprofessor',
      address: 'Kerkstraat 23, Eindhoven',
      city: 'Eindhoven',
      specialty: 'Knus speciaalbiercafé met persoonlijke aanbevelingen en zeldzame bieren',
      recommendedBeer: 'Belgische Geuze of Farmhouse Ale',
      themeTag: 'speciaalbier',
      lat: 51.4375,
      lng: 5.4796,
    },
    {
      pubName: 'Café Spijker',
      address: 'Stratumseind 34, Eindhoven',
      city: 'Eindhoven',
      specialty: 'Gezellig biercafé op Stratumseind met fijne speciaalbieren naast het feestgedruis',
      recommendedBeer: 'Hertog Jan Weizener of Triple',
      themeTag: 'mix',
      lat: 51.4369,
      lng: 5.4812,
    },
    {
      pubName: 'De Oude Rechtbank',
      address: 'Stratumseind 32, Eindhoven',
      city: 'Eindhoven',
      specialty: 'Monumentaal pand met groot binnenterras en ruime bierkaart',
      recommendedBeer: 'Eindhovens Blond of Seizoensbier',
      themeTag: 'mix',
      lat: 51.4372,
      lng: 5.4809,
    },
  ],
  groningen: [
    {
      pubName: 'De Pintelier',
      address: 'Kleine Kromme Elleboog 9, Groningen',
      city: 'Groningen',
      specialty: 'Hét Belgische biercafé van Groningen met warme huiskamersfeer',
      recommendedBeer: 'Rochefort 8 of Tripel Karmeliet van de tap',
      themeTag: 'speciaalbier',
      lat: 53.2181,
      lng: 6.5632,
    },
    {
      pubName: 'Brouwerij Martinus',
      address: 'Kostersgang 32-34, Groningen',
      city: 'Groningen',
      specialty: 'Zelfbrouwende Groningse stadsbrouwerij met proeflokaal en dakterras',
      recommendedBeer: 'Martinus Binnenstad Blond of IPA',
      themeTag: 'speciaalbier',
      lat: 53.2165,
      lng: 6.5719,
    },
    {
      pubName: 'Café De Koffer',
      address: 'Nieuwe Blekerstraat 1, Groningen',
      city: 'Groningen',
      specialty: 'Gepassioneerd speciaalbiercafé met meer dan 300 bieren op de kaart',
      recommendedBeer: 'Baxbier Koning Honing of buitenlandse craft tap',
      themeTag: 'speciaalbier',
      lat: 53.2169,
      lng: 6.5571,
    },
    {
      pubName: 'Café Wolthoorn & Co',
      address: 'Turftorenstraat 6, Groningen',
      city: 'Groningen',
      specialty: 'Monumentale bruine kroeg uit 1924 met authentiek interieur',
      recommendedBeer: 'Westmalle Dubbel van de tap',
      themeTag: 'bruin',
      lat: 53.2183,
      lng: 6.5624,
    },
    {
      pubName: 'Baxbier Proeflokaal',
      address: 'Friesestraatweg 201-2A, Groningen',
      city: 'Groningen',
      specialty: 'Stoer Gronings proeflokaal direct aan het Reitdiep',
      recommendedBeer: 'Baxbier Koud Vuur of Koning Honing',
      themeTag: 'speciaalbier',
      lat: 53.2229,
      lng: 6.5446,
    },
    {
      pubName: 'De Drie Gezusters',
      address: 'Grote Markt 36-39, Groningen',
      city: 'Groningen',
      specialty: 'Iconisch café-complex op de Grote Markt met verschillende zalen en taps',
      recommendedBeer: 'Speciaalbier van de tap op de Grote Markt',
      themeTag: 'mix',
      lat: 53.2187,
      lng: 6.5679,
    },
    {
      pubName: 'Café De Uurwerker',
      address: 'Uurwerkersplein 1, Groningen',
      city: 'Groningen',
      specialty: 'Levendige stadsbar met terras en mooie selectie craftbieren',
      recommendedBeer: 'NEIPA of fris witbier van het vat',
      themeTag: 'mix',
      lat: 53.2186,
      lng: 6.5608,
    },
  ],
  maastricht: [
    {
      pubName: 'Café De Gouverneur',
      address: 'Boschstraat 105A, Maastricht',
      city: 'Maastricht',
      specialty: 'Bekend speciaalbiercafé met meer dan 300 bieren en gezellige binnentuin',
      recommendedBeer: 'Zundert Trappist of Gouverneur Blond',
      themeTag: 'speciaalbier',
      lat: 50.8531,
      lng: 5.6897,
    },
    {
      pubName: 'In den Ouden Vogelstruys',
      address: 'Vrijthof 15, Maastricht',
      city: 'Maastricht',
      specialty: 'Het oudste café van Maastricht (sinds 1730), de huiskamer van het Vrijthof',
      recommendedBeer: 'Gulpener Mestreechs Aajt of Korenwolf',
      themeTag: 'bruin',
      lat: 50.8485,
      lng: 5.6879,
    },
    {
      pubName: 'Stadsbrouwerij Maastricht',
      address: 'Oeverwal 12, Maastricht',
      city: 'Maastricht',
      specialty: 'Proeflokaal aan de Maas in het historische Wijck',
      recommendedBeer: 'Maastrichtse Maltezer of Mergelwit',
      themeTag: 'speciaalbier',
      lat: 50.8482,
      lng: 5.6968,
    },
    {
      pubName: 'Café Falstaff',
      address: 'Sint Amorsplein 6, Maastricht',
      city: 'Maastricht',
      specialty: 'Bourgondisch speciaalbiercafé op een van de mooiste pleintjes van de stad',
      recommendedBeer: 'Sint Bernardus Tripel of La Chouffe',
      themeTag: 'mix',
      lat: 50.8487,
      lng: 5.6908,
    },
    {
      pubName: 'Café Take One',
      address: 'Rechtstraat 28, Maastricht',
      city: 'Maastricht',
      specialty: 'Sfeervol biercafé in Wyck met een uitstekende collectie Belgische en Limburgse bieren',
      recommendedBeer: 'Belgische Trappist of Limburgs speciaalbier',
      themeTag: 'speciaalbier',
      lat: 50.8501,
      lng: 5.6987,
    },
    {
      pubName: 'Café In de Karkol',
      address: 'Stokstraat 5, Maastricht',
      city: 'Maastricht',
      specialty: 'Echt Maastrichts bruin stamcafé in het historische Stokstraatkwartier',
      recommendedBeer: 'Brand Up of Gulpener Ur-Pilsner',
      themeTag: 'bruin',
      lat: 50.8476,
      lng: 5.6929,
    },
    {
      pubName: 'Café De Bóbbel',
      address: 'Wolfstraat 32, Maastricht',
      city: 'Maastricht',
      specialty: 'Bourgondische bruine kroeg waar locals samenkomen voor bier en gezelligheid',
      recommendedBeer: 'Karmeliet Tripel of seizoensbier',
      themeTag: 'bruin',
      lat: 50.8484,
      lng: 5.6915,
    },
  ],
  'den bosch': [
    {
      pubName: 'Jongens van De Wit',
      address: 'Paleisbrug / Vughterstraat 175, Den Bosch',
      city: 'Den Bosch',
      specialty: 'Stadsbrouwerij en bruin proeflokaal met eigen gebrouwen Bossche bieren',
      recommendedBeer: 'Witbier of Bossche Tripel van eigen ketel',
      themeTag: 'speciaalbier',
      lat: 51.6845,
      lng: 5.3016,
    },
    {
      pubName: 'Bar Le Duc',
      address: 'Korenbloemstraat 16, Den Bosch',
      city: 'Den Bosch',
      specialty: 'Bossche speciaalbierparel met eigen gebrouwen bieren en 150+ keuzes',
      recommendedBeer: 'Le Duc Blond of Brabantse Quadrupel',
      themeTag: 'speciaalbier',
      lat: 51.6898,
      lng: 5.3014,
    },
    {
      pubName: "Café 't Paultje",
      address: 'Lepelstraat 29A, Den Bosch',
      city: 'Den Bosch',
      specialty: 'Beroemd speciaalbiercafé in de gezellige Uilenburg',
      recommendedBeer: 'Belgische Geuze of Zware Donkere Klassieker',
      themeTag: 'bruin',
      lat: 51.6892,
      lng: 5.3007,
    },
    {
      pubName: 'Café Reinders',
      address: 'Kruisstraat 29, Den Bosch',
      city: 'Den Bosch',
      specialty: 'Bourgondisch café in het hart van de Korte Putstraat / Kruisstraat',
      recommendedBeer: 'Hertog Jan Grand Prestige of La Trappe',
      themeTag: 'mix',
      lat: 51.6889,
      lng: 5.3025,
    },
    {
      pubName: 'Café De Palm',
      address: 'Hinthamerstraat 52, Den Bosch',
      city: 'Den Bosch',
      specialty: 'Authentiek Bossche bruine kroeg met levendige bar en mooie bieren op tap',
      recommendedBeer: 'Belgisch Abdijbier of Bock',
      themeTag: 'bruin',
      lat: 51.6894,
      lng: 5.3069,
    },
    {
      pubName: 'Biercafé Jeronimus',
      address: 'Markt 17, Den Bosch',
      city: 'Den Bosch',
      specialty: 'Gezellig biercafé aan de Markt met ruime tapselectie en uitzicht op het plein',
      recommendedBeer: 'Bossche Tripel of Hazy IPA',
      themeTag: 'mix',
      lat: 51.6893,
      lng: 5.3037,
    },
    {
      pubName: 'Brouwerij Boegbeeld / Bossche Brouwers',
      address: 'Tramkade 22, Den Bosch',
      city: 'Den Bosch',
      specialty: 'Creatieve stadsbrouwerij op het industriële Tramkade-terrein',
      recommendedBeer: 'Vers gebrouwen craftbier van de tap',
      themeTag: 'speciaalbier',
      lat: 51.6967,
      lng: 5.2943,
    },
  ],
  nijmegen: [
    {
      pubName: 'In de Blaauwe Hand',
      address: 'Achter de Hoofdwacht 3, Nijmegen',
      city: 'Nijmegen',
      specialty: 'Het oudste café van Nijmegen (sinds 1542) met prachtige speciaalbierselectie',
      recommendedBeer: 'Oersoep Speciaalbier of Trappist van het vat',
      themeTag: 'bruin',
      lat: 51.8476,
      lng: 5.8628,
    },
    {
      pubName: 'Café Samson',
      address: 'Houtstraat 4, Nijmegen',
      city: 'Nijmegen',
      specialty: 'Bekroond speciaalbiercafé met meer dan 25 taps en 100+ flesbieren',
      recommendedBeer: 'Wisselende Nijmeegse Craft IPA of Sour',
      themeTag: 'speciaalbier',
      lat: 51.8449,
      lng: 5.8641,
    },
    {
      pubName: 'Stadsbrouwerij De Hemel',
      address: 'Franseplaats 1, Nijmegen',
      city: 'Nijmegen',
      specialty: 'Brouwerij en proeflokaal in de eeuwenoude Commanderie van Sint Jan',
      recommendedBeer: 'De Hemel Serafijn of Nieuw Ligt',
      themeTag: 'speciaalbier',
      lat: 51.8482,
      lng: 5.8617,
    },
    {
      pubName: 'Bierhoeder',
      address: 'Bloemerstraat 86, Nijmegen',
      city: 'Nijmegen',
      specialty: 'Craft beer bar met vooruitstrevende kleine brouwerijen op tap',
      recommendedBeer: 'DIPA of Imperial Pastry Stout van de tap',
      themeTag: 'speciaalbier',
      lat: 51.8434,
      lng: 5.8632,
    },
    {
      pubName: 'Café De Opera',
      address: 'Koningsplein 10, Nijmegen',
      city: 'Nijmegen',
      specialty: 'Sfeervol café in de Nijmeegse binnenstad met ruime speciaalbierkaart',
      recommendedBeer: 'Belgische Tripel of Oersoep Blond',
      themeTag: 'mix',
      lat: 51.8442,
      lng: 5.8648,
    },
    {
      pubName: 'Café Jos Meesterschenkerij',
      address: 'Daalseweg 309, Nijmegen',
      city: 'Nijmegen',
      specialty: 'Bekroonde speciaalbierkroeg in Nijmegen-Oost met tientallen bijzondere taps',
      recommendedBeer: 'Zeldzame wisseltap of Quadrupel',
      themeTag: 'speciaalbier',
      lat: 51.8384,
      lng: 5.8768,
    },
    {
      pubName: 'Café De Kroon',
      address: 'Daalseweg 164, Nijmegen',
      city: 'Nijmegen',
      specialty: 'Gezellige bruine buurtkroeg met vaste stamgasten en goed verzorgde tap',
      recommendedBeer: 'La Chouffe of Weizen van de tap',
      themeTag: 'bruin',
      lat: 51.8414,
      lng: 5.8732,
    },
  ],
  tilburg: [
    {
      pubName: 'Kandinsky Beer Bar',
      address: 'Telegraafstraat 58, Tilburg',
      city: 'Tilburg',
      specialty: 'Top 10 speciaalbiercafé van Nederland met meer dan 250 bieren',
      recommendedBeer: 'La Trappe Isid’or of Belgische Lambiek',
      themeTag: 'speciaalbier',
      lat: 51.5582,
      lng: 5.0846,
    },
    {
      pubName: 'LOC Brewery Taproom',
      address: 'Burgemeester Brokxlaan 20, Tilburg',
      city: 'Tilburg',
      specialty: 'Tilburgse craft brouwerij in de hippe Spoorzone',
      recommendedBeer: 'LOC Hop met de Giet of Tilburgs Blond',
      themeTag: 'speciaalbier',
      lat: 51.5612,
      lng: 5.0861,
    },
    {
      pubName: 'Biercafé Bakker',
      address: 'Korte Heuvel 22, Tilburg',
      city: 'Tilburg',
      specialty: 'Gezellige huiskamer aan de Korte Heuvel met uitgebreide bierkaart',
      recommendedBeer: 'KraftBier of Brabantse Tripel',
      themeTag: 'bruin',
      lat: 51.5562,
      lng: 5.0908,
    },
    {
      pubName: 'Café Slagroom',
      address: 'Korte Heuvel 20, Tilburg',
      city: 'Tilburg',
      specialty: 'Levendig Tilburgs café op de Korte Heuvel met fijne bieren en terras',
      recommendedBeer: 'La Trappe Blond of IPA',
      themeTag: 'mix',
      lat: 51.5563,
      lng: 5.0906,
    },
    {
      pubName: 'Café Weemoed',
      address: 'Korte Heuvel 30, Tilburg',
      city: 'Tilburg',
      specialty: 'Authentiek bruin café waar muziek en goed bier samenkomen',
      recommendedBeer: 'Belgische Dubbel of Seizoensbier',
      themeTag: 'bruin',
      lat: 51.5561,
      lng: 5.0912,
    },
    {
      pubName: 'Stadsbrouwerij 013',
      address: 'Piushaven 1, Tilburg',
      city: 'Tilburg',
      specialty: 'Brouwerij en proeflokaal aan het water van de bruisende Piushaven',
      recommendedBeer: '013 Kruik of Tilburgse Tripel',
      themeTag: 'speciaalbier',
      lat: 51.5504,
      lng: 5.0956,
    },
  ],
  antwerpen: [
    {
      pubName: 'Kulminator',
      address: 'Vleminckveld 32, Antwerpen',
      city: 'Antwerpen',
      specialty: 'Wereldberoemd biercafé gespecialiseerd in gerijpte kelderbieren',
      recommendedBeer: 'Gerijpte Chimay Blauw of Pannepot',
      themeTag: 'speciaalbier',
      lat: 51.2149,
      lng: 4.4038,
    },
    {
      pubName: 'Billies Bier Kafétaria',
      address: 'Kammenstraat 12, Antwerpen',
      city: 'Antwerpen',
      specialty: 'Moderne craft beer bar met Belgische en internationale topbrouwerijen',
      recommendedBeer: 'Vers getapte Craft IPA of Oude Geuze',
      themeTag: 'speciaalbier',
      lat: 51.2175,
      lng: 4.4012,
    },
    {
      pubName: 'Paters Vaetje',
      address: 'Blauwmoezelstraat 1, Antwerpen',
      city: 'Antwerpen',
      specialty: 'Klassiek Antwerps biercafé aan de voet van de Onze-Lieve-Vrouwekathedraal',
      recommendedBeer: 'Bolleke De Koninck of Westmalle Tripel',
      themeTag: 'bruin',
      lat: 51.2206,
      lng: 4.4008,
    },
    {
      pubName: 'Stadsbrouwerij De Koninck',
      address: 'Mechelsesteenweg 291, Antwerpen',
      city: 'Antwerpen',
      specialty: 'De thuisbasis van het Antwerpse Bolleke en Wild Jo',
      recommendedBeer: 'Vers getapt Bolleke De Koninck',
      themeTag: 'mix',
      lat: 51.1996,
      lng: 4.4192,
    },
    {
      pubName: 'Oud Arsenaal',
      address: 'Maria Pijpelincxstraat 4, Antwerpen',
      city: 'Antwerpen',
      specialty: 'Echte Antwerpse bruine volkskroeg met authentiek karakter',
      recommendedBeer: 'Duvel of Bolleke van de tap',
      themeTag: 'bruin',
      lat: 51.2152,
      lng: 4.4067,
    },
    {
      pubName: 'Bier Central Antwerpen',
      address: 'De Keyserlei 25, Antwerpen',
      city: 'Antwerpen',
      specialty: 'Gigantische bierencyclopedie met meer dan 300 Belgische bieren',
      recommendedBeer: 'Westvleteren of Tripel Karmeliet',
      themeTag: 'speciaalbier',
      lat: 51.2174,
      lng: 4.4178,
    },
    {
      pubName: 'Elfde Gebod',
      address: 'Torfbrug 10, Antwerpen',
      city: 'Antwerpen',
      specialty: 'Uniek kroeginterieur vol heiligenbeelden vlakbij de kathedraal',
      recommendedBeer: 'Belgisch abdijbier of Trappist',
      themeTag: 'mix',
      lat: 51.2211,
      lng: 4.4009,
    },
  ],
};

function normalizePlaceKey(city: string): string {
  const clean = city.trim().toLowerCase();
  if (clean === "'s-hertogenbosch" || clean === 's-hertogenbosch' || clean === 'hertogenbosch') {
    return 'den bosch';
  }
  if (clean === "'s-gravenhage" || clean === 's-gravenhage' || clean === 'gravenhage') {
    return 'den haag';
  }
  return clean;
}

function formatCityDisplayName(city: string): string {
  const trimmed = city.trim();
  if (!trimmed) return 'Jouw Plaats';
  return trimmed
    .split(/\s+/)
    .map((word) => {
      if (word.toLowerCase() === 'den' || word.toLowerCase() === 'aan' || word.toLowerCase() === 'op') {
        return word.toLowerCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

/**
 * Sorteert stops in een logische wandelvolgorde (Nearest-Neighbor route op coördinaten).
 */
function sortStopsByWalkingRoute<T extends { lat?: number; lng?: number }>(stops: T[]): T[] {
  if (stops.length <= 2) return stops;
  const withCoords = stops.filter(
    (s) => typeof s.lat === 'number' && typeof s.lng === 'number'
  );
  if (withCoords.length < 2) return stops;

  const remaining = [...stops];
  const ordered: T[] = [remaining.shift()!];

  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1];
    if (typeof last.lat !== 'number' || typeof last.lng !== 'number') {
      ordered.push(remaining.shift()!);
      continue;
    }
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      if (typeof candidate.lat === 'number' && typeof candidate.lng === 'number') {
        const dLat = candidate.lat - last.lat;
        const dLng = candidate.lng - last.lng;
        const dist = dLat * dLat + dLng * dLng;
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }
  return ordered;
}

export function loadPubCrawlsForUser(userId: string): PubCrawl[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`${PUB_CRAWLS_STORAGE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePubCrawlsForUser(userId: string, crawls: PubCrawl[]): void {
  if (!userId) return;
  try {
    localStorage.setItem(`${PUB_CRAWLS_STORAGE_PREFIX}${userId}`, JSON.stringify(crawls));
  } catch {
    // Ignore quota errors
  }
}

export function loadActivePubCrawl(userId: string): ActivePubCrawlState | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(`${ACTIVE_PUB_CRAWL_STORAGE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActivePubCrawlState;
    if (!parsed || !parsed.pubCrawl || !Array.isArray(parsed.pubCrawl.stops)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveActivePubCrawl(
  userId: string,
  state: ActivePubCrawlState | null
): void {
  if (!userId) return;
  try {
    const key = `${ACTIVE_PUB_CRAWL_STORAGE_PREFIX}${userId}`;
    if (!state) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(state));
    }
  } catch {
    // Ignore storage errors
  }
}

const RECENT_GENERATED_PUBS_KEY = 'cervisium_recent_crawl_pubs_v1';

function loadRecentPubHistory(cityKey: string): string[][] {
  try {
    const raw = sessionStorage.getItem(RECENT_GENERATED_PUBS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, string[][]>;
    const list = parsed?.[cityKey];
    return Array.isArray(list) ? list.filter(Array.isArray) : [];
  } catch {
    return [];
  }
}

function recordRecentPubHistory(cityKey: string, pubNames: string[]): void {
  try {
    const raw = sessionStorage.getItem(RECENT_GENERATED_PUBS_KEY);
    const parsed: Record<string, string[][]> = raw ? JSON.parse(raw) : {};
    const prev = Array.isArray(parsed[cityKey]) ? parsed[cityKey] : [];
    const normalized = pubNames.map((n) => n.trim().toLowerCase()).filter(Boolean);
    parsed[cityKey] = [normalized, ...prev].slice(0, 3);
    sessionStorage.setItem(RECENT_GENERATED_PUBS_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
}

function approxDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = (lat2 - lat1) * 111.32;
  const avgLatRad = ((lat1 + lat2) / 2) * (Math.PI / 180);
  const dLng = (lng2 - lng1) * 111.32 * Math.cos(avgLatRad);
  return Math.sqrt(dLat * dLat + dLng * dLng);
}

function pickWeightedIndex<T>(items: T[], getWeight: (item: T) => number): number {
  let total = 0;
  const weights = items.map((item) => {
    const w = Math.max(0.001, getWeight(item));
    total += w;
    return w;
  });
  let r = Math.random() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return items.length - 1;
}

export async function generateCityPubCrawl(params: {
  city: string;
  stopCount: number;
  theme: PubCrawlTheme;
  knownDeals?: PubDeal[];
  userTastingLocations?: string[];
  excludePubNames?: string[];
  savedPubNames?: string[];
  createdBy?: string;
}): Promise<PubCrawl> {
  const displayCity = formatCityDisplayName(params.city);
  const normalizedKey = normalizePlaceKey(params.city);
  const stopCount = Math.min(8, Math.max(2, params.stopCount || 4));
  const theme = params.theme || 'mix';

  interface CandidatePub {
    pubName: string;
    address: string;
    city: string;
    specialty: string;
    recommendedBeer: string;
    lat?: number;
    lng?: number;
    source: 'curated' | 'deal' | 'osm' | 'fallback';
    baseWeight: number;
  }

  const recentHistory = loadRecentPubHistory(normalizedKey);
  const explicitExcludes = new Set(
    (params.excludePubNames || []).map((n) => n.trim().toLowerCase()).filter(Boolean)
  );
  const lastRunSet = new Set([...(recentHistory[0] || []), ...explicitExcludes]);
  const prevRunSet = new Set(recentHistory[1] || []);
  const olderRunSet = new Set(recentHistory[2] || []);
  const savedSet = new Set(
    (params.savedPubNames || []).map((n) => n.trim().toLowerCase()).filter(Boolean)
  );

  const candidates: CandidatePub[] = [];
  const seenNames = new Set<string>();
  const addCandidate = (c: CandidatePub) => {
    const key = c.pubName.trim().toLowerCase();
    if (!key || seenNames.has(key)) return;
    seenNames.add(key);
    candidates.push(c);
  };

  // 1. Voeg gecureerde kroegen voor deze stad toe met bescheiden populariteitsgewicht (niet meer altijd vast op #1-3!)
  const curated = CURATED_PUBS_BY_CITY[normalizedKey] || [];
  for (const item of curated) {
    const themeBonus = item.themeTag === theme ? 2.1 : theme === 'mix' ? 1.85 : 1.4;
    addCandidate({
      pubName: item.pubName,
      address: item.address,
      city: item.city,
      specialty: item.specialty,
      recommendedBeer: item.recommendedBeer,
      lat: item.lat,
      lng: item.lng,
      source: 'curated',
      baseWeight: themeBonus,
    });
  }

  // 2. Voeg bekende cafés uit de Bier & Kroeg Acties van dezelfde plaats toe
  if (Array.isArray(params.knownDeals)) {
    for (const deal of params.knownDeals) {
      if (normalizePlaceKey(deal.city) === normalizedKey) {
        addCandidate({
          pubName: deal.pubName,
          address: deal.address || `Centrum, ${displayCity}`,
          city: displayCity,
          specialty: deal.dealTitle || 'Bekend speciaalbiercafé met wisselende tapselectie',
          recommendedBeer: deal.beerBrand || 'Speciaalbier van de tap',
          lat: deal.lat,
          lng: deal.lng,
          source: 'deal',
          baseWeight: 1.85,
        });
      }
    }
  }

  // 3. Vraag live lokale kroegen op uit OpenStreetMap via onze backend (werkt voor élke stad én elk dorp!)
  let resolvedPlaceName = displayCity;
  try {
    const headers = await buildServerAuthHeaders(true);
    const res = await fetch('/api/pub-crawls/generate', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        city: params.city.trim(),
        stopCount,
        theme,
        excludePubNames: Array.from(lastRunSet).slice(0, 30),
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        city?: string;
        osmPubs?: Array<{
          pubName: string;
          address: string;
          specialty: string;
          recommendedBeer: string;
          lat?: number;
          lng?: number;
          score?: number;
        }>;
      };
      if (data.city) {
        resolvedPlaceName = formatCityDisplayName(data.city);
      }
      if (Array.isArray(data.osmPubs)) {
        for (const osm of data.osmPubs) {
          const isCraftSpot = /brouwerij|proeflokaal|biercaf|brewpub|taproom/i.test(
            `${osm.pubName} ${osm.specialty}`
          );
          addCandidate({
            pubName: osm.pubName,
            address: osm.address || `Centrum, ${resolvedPlaceName}`,
            city: resolvedPlaceName,
            specialty: osm.specialty,
            recommendedBeer: osm.recommendedBeer,
            lat: osm.lat,
            lng: osm.lng,
            source: 'osm',
            baseWeight: isCraftSpot ? 2.0 : 1.55,
          });
        }
      }
    }
  } catch {
    // Val terug op lokale gegevens wanneer offline
  }

  // 4. Als er nog plaatsen over zijn voor een kleiner dorp, vul aan met authentieke dorpskroeg-suggesties
  const villageFallbacks = [
    {
      pubName: `Grand Café & Proeflokaal ${resolvedPlaceName}`,
      address: `Markt / Dorpsstraat, ${resolvedPlaceName}`,
      specialty: `Gezellig startpunt midden in het centrum van ${resolvedPlaceName}`,
      recommendedBeer: 'Frisse Weizen of Blond van de tap',
    },
    {
      pubName: `Biercafé De Stamtafel (${resolvedPlaceName})`,
      address: `Kerkplein, ${resolvedPlaceName}`,
      specialty: `Sfeervol bruin café met verrassend mooie speciaalbierkaart in ${resolvedPlaceName}`,
      recommendedBeer: 'Belgische Tripel of lokaal seizoensbier',
    },
    {
      pubName: `Taverne 't Oude Raadhuis (${resolvedPlaceName})`,
      address: `Raadhuisstraat, ${resolvedPlaceName}`,
      specialty: 'Karakteristieke dorpskroeg met terras en hapjesplank',
      recommendedBeer: 'Krachtige IPA of Abdij Dubbel',
    },
    {
      pubName: `Proeflokaal De Brouwerij (${resolvedPlaceName})`,
      address: `Hoofdstraat, ${resolvedPlaceName}`,
      specialty: 'Ideale afsluiter van de kroegentocht met donkere bieren en proefplankjes',
      recommendedBeer: 'Quadrupel of Barrel Aged afsluiter',
    },
    {
      pubName: `Café De Herberg (${resolvedPlaceName})`,
      address: `Brink / Marktplein, ${resolvedPlaceName}`,
      specialty: 'Authentieke kroeg waar locals samenkomen voor een goed glas bier',
      recommendedBeer: 'Speciaalbier van de wisseltap',
    },
    {
      pubName: `Eet- & Biercafé De Linde (${resolvedPlaceName})`,
      address: `Stationsweg / Centrum, ${resolvedPlaceName}`,
      specialty: 'Gemoedelijk café op loopafstand met ruime keuze op fles en tap',
      recommendedBeer: 'Gouden Carolus of La Chouffe',
    },
  ];

  // Shuffle fallbacks licht zodat ook bij een klein dorp variatie ontstaat
  const shuffledFallbacks = [...villageFallbacks].sort(() => Math.random() - 0.5);
  for (const fb of shuffledFallbacks) {
    if (candidates.length >= stopCount) break;
    addCandidate({
      pubName: fb.pubName,
      address: fb.address,
      city: resolvedPlaceName,
      specialty: fb.specialty,
      recommendedBeer: fb.recommendedBeer,
      source: 'fallback',
      baseWeight: 0.5,
    });
  }

  // 5. Gewogen willekeurige selectie met cooldown voor recent getoonde kroegen + mix van klassiekers & lokale ontdekkingen
  const remaining = [...candidates];
  const picked: CandidatePub[] = [];
  const nonCuratedCount = remaining.filter((c) => c.source !== 'curated' && c.source !== 'fallback').length;
  // Als er genoeg lokale OSM-kroegen zijn, laat maximaal de helft uit de vaste klassiekers komen
  const maxCuratedStops =
    nonCuratedCount >= Math.max(2, Math.ceil(stopCount / 2))
      ? Math.max(1, Math.floor(stopCount / 2))
      : stopCount;
  let pickedCuratedCount = 0;

  while (picked.length < stopCount && remaining.length > 0) {
    const pickedCoords = picked.filter(
      (p): p is CandidatePub & { lat: number; lng: number } =>
        typeof p.lat === 'number' && typeof p.lng === 'number'
    );
    const anchor = pickedCoords[0];

    const getCandidateWeight = (c: CandidatePub): number => {
      const lower = c.pubName.trim().toLowerCase();
      let w = c.baseWeight;

      // Sterke afkoelperiode voor kroegen die in de vorige 1-3 kroegentochten zaten
      if (lastRunSet.has(lower)) {
        w *= 0.05;
      } else if (prevRunSet.has(lower)) {
        w *= 0.22;
      } else if (olderRunSet.has(lower)) {
        w *= 0.55;
      }

      // Lichte stimulans om kroegen te kiezen die nog niet in een opgeslagen tocht staan
      if (savedSet.has(lower)) {
        w *= 0.65;
      }

      // Zorg dat klassiekers niet altijd alle plekken innemen wanneer er genoeg lokale kroegen zijn
      if (c.source === 'curated' && pickedCuratedCount >= maxCuratedStops) {
        w *= 0.15;
      }

      // Houd de route op aangename loopafstand rondom het gekozen startpunt
      if (anchor && typeof c.lat === 'number' && typeof c.lng === 'number') {
        const distKm = approxDistanceKm(anchor.lat, anchor.lng, c.lat, c.lng);
        if (distKm <= 2.2) {
          w *= 1.35;
        } else if (distKm > 4.2) {
          w *= 0.35;
        }
      }

      return w;
    };

    const chosenIdx = pickWeightedIndex(remaining, getCandidateWeight);
    const [chosen] = remaining.splice(chosenIdx, 1);
    picked.push(chosen);
    if (chosen.source === 'curated') {
      pickedCuratedCount += 1;
    }
  }

  // Begin de wandelvolgorde vanaf een willekeurig gekozen kroeg uit de selectie zodat ook de looprichting varieert
  if (picked.length > 2) {
    const randomStartIdx = Math.floor(Math.random() * picked.length);
    const [startStop] = picked.splice(randomStartIdx, 1);
    picked.unshift(startStop);
  }

  const selected = sortStopsByWalkingRoute(picked);

  recordRecentPubHistory(
    normalizedKey,
    selected.map((s) => s.pubName)
  );

  const stops: PubCrawlStop[] = selected.map((item, idx) => ({
    id: `stop_${Date.now()}_${idx + 1}`,
    pubName: item.pubName,
    address: item.address,
    city: item.city || resolvedPlaceName,
    specialty: item.specialty,
    recommendedBeer: item.recommendedBeer,
    lat: item.lat,
    lng: item.lng,
  }));

  const themeLabels: Record<PubCrawlTheme, string> = {
    speciaalbier: 'Speciaalbier & Proeflokalen Route',
    bruin: 'Authentieke Bruine Kroegentocht',
    mix: 'Gezellige Kroegentocht',
  };

  return {
    id: `crawl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: `${themeLabels[theme]} — ${resolvedPlaceName}`,
    city: resolvedPlaceName,
    description: `Complete kroegentocht langs ${stops.length} gevarieerde kroegen in ${resolvedPlaceName}. Start de tocht om onderweg met één klik de juiste kroeg in te vullen bij elk biertje dat je aanmeldt!`,
    stops,
    createdBy: params.createdBy || 'Cervisium Routeplanner',
    createdAt: new Date().toISOString(),
  };
}

export async function sharePubCrawlWithFriendApi(
  friendId: string,
  pubCrawl: PubCrawl
): Promise<{ ok: boolean; message: string }> {
  try {
    const headers = await buildServerAuthHeaders(true);
    const res = await fetch('/api/pub-crawls/share', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ friendId, pubCrawl }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: string;
      error?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        message: data.error || 'Kon kroegentocht niet delen met je vriend.',
      };
    }
    return {
      ok: true,
      message: data.message || 'Uitnodiging verstuurd naar je vriend!',
    };
  } catch {
    return {
      ok: false,
      message: 'Netwerkfout bij het delen van de kroegentocht.',
    };
  }
}

export async function sharePubCrawlWithFriendsApi(
  friendIds: string[],
  pubCrawl: PubCrawl
): Promise<{ ok: boolean; message: string; sentCount?: number }> {
  try {
    const headers = await buildServerAuthHeaders(true);
    const res = await fetch('/api/pub-crawls/share', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ friendIds, pubCrawl }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: string;
      sentCount?: number;
      error?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        message: data.error || 'Kon kroegentocht niet delen met je vrienden.',
      };
    }
    return {
      ok: true,
      sentCount: data.sentCount ?? friendIds.length,
      message:
        data.message ||
        'Uitnodiging verstuurd! Je vrienden krijgen een melding om te accepteren of af te wijzen.',
    };
  } catch {
    return {
      ok: false,
      message: 'Netwerkfout bij het versturen van de uitnodigingen.',
    };
  }
}

export async function fetchPendingPubCrawlInvites(): Promise<PubCrawlInvite[]> {
  try {
    const headers = await buildServerAuthHeaders(false);
    const res = await fetch('/api/pub-crawls/invites', {
      method: 'GET',
      credentials: 'include',
      headers,
    });
    if (!res.ok) return [];
    const data = (await res.json().catch(() => ({}))) as { invites?: PubCrawlInvite[] };
    return Array.isArray(data.invites) ? data.invites : [];
  } catch {
    return [];
  }
}

export async function respondToPubCrawlInviteApi(
  inviteId: string,
  decision: 'accepted' | 'declined'
): Promise<{
  ok: boolean;
  decision: 'accepted' | 'declined';
  pubCrawl?: PubCrawl;
  message: string;
}> {
  try {
    const headers = await buildServerAuthHeaders(true);
    const res = await fetch(`/api/pub-crawls/invites/${encodeURIComponent(inviteId)}/respond`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ decision }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      decision?: 'accepted' | 'declined';
      pubCrawl?: PubCrawl;
      message?: string;
      error?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        decision,
        message: data.error || 'Kon reactie niet verwerken.',
      };
    }
    return {
      ok: true,
      decision: data.decision || decision,
      pubCrawl: data.pubCrawl,
      message:
        data.message ||
        (decision === 'accepted' ? 'Kroegentocht geaccepteerd!' : 'Uitnodiging afgewezen.'),
    };
  } catch {
    return {
      ok: false,
      decision,
      message: 'Netwerkfout bij het verwerken van de uitnodiging.',
    };
  }
}

export async function fetchPubCrawlWalkingRoute(params: {
  city: string;
  stops: PubCrawlStop[];
  userLocation?: { lat: number; lng: number } | null;
}): Promise<PubCrawlRouteData | null> {
  try {
    const headers = await buildServerAuthHeaders(true);
    const res = await fetch('/api/pub-crawls/route', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(params),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as PubCrawlRouteData;
    if (!data || !Array.isArray(data.stops)) return null;
    return data;
  } catch {
    return null;
  }
}

export async function fetchOpenStreetView(params: {
  lat?: number;
  lng?: number;
  pubName: string;
  city: string;
}): Promise<StreetViewResponse | null> {
  try {
    const qs = new URLSearchParams();
    if (typeof params.lat === 'number' && Number.isFinite(params.lat)) {
      qs.set('lat', String(params.lat));
    }
    if (typeof params.lng === 'number' && Number.isFinite(params.lng)) {
      qs.set('lng', String(params.lng));
    }
    qs.set('pubName', params.pubName);
    qs.set('city', params.city);

    const headers = await buildServerAuthHeaders(false);
    const res = await fetch(`/api/pub-crawls/street-view?${qs.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as StreetViewResponse;
    if (!data || !Array.isArray(data.photos)) return null;
    return data;
  } catch {
    return null;
  }
}

export function buildOpenStreetMapWalkingRouteUrl(stops: PubCrawlStop[]): string {
  const valid = stops.filter(
    (s) => typeof s.lat === 'number' && typeof s.lng === 'number'
  );
  if (valid.length >= 2) {
    const first = valid[0];
    const last = valid[valid.length - 1];
    return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=${first.lat}%2C${first.lng}%3B${last.lat}%2C${last.lng}`;
  }
  if (valid.length === 1) {
    return `https://www.openstreetmap.org/?mlat=${valid[0].lat}&mlon=${valid[0].lng}#map=18/${valid[0].lat}/${valid[0].lng}`;
  }
  return 'https://www.openstreetmap.org/';
}

export async function syncPubCrawlsToServer(pubCrawls: PubCrawl[]): Promise<void> {
  try {
    const headers = await buildServerAuthHeaders(true);
    await fetch('/api/me/records/sync', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ pubCrawls }),
    });
  } catch {
    // Ignore offline errors
  }
}

export async function deletePubCrawlFromServer(crawlId: string): Promise<void> {
  try {
    const headers = await buildServerAuthHeaders(false);
    await fetch(`/api/me/records/pubCrawls/${encodeURIComponent(crawlId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers,
    });
  } catch {
    // Ignore offline errors
  }
}

export function encodePubCrawlShareParam(crawl: PubCrawl): string {
  const compact = {
    t: crawl.title,
    c: crawl.city,
    d: crawl.description || '',
    by: crawl.createdBy || '',
    s: crawl.stops.map((st) => ({
      n: st.pubName,
      a: st.address,
      sp: st.specialty || '',
      b: st.recommendedBeer || '',
    })),
  };
  const json = JSON.stringify(compact);
  return encodeURIComponent(btoa(unescape(encodeURIComponent(json))));
}

export function decodePubCrawlShareParam(encoded: string): PubCrawl | null {
  try {
    const raw = decodeURIComponent(encoded);
    const json = decodeURIComponent(escape(atob(raw)));
    const parsed = JSON.parse(json) as {
      t?: string;
      c?: string;
      d?: string;
      by?: string;
      s?: Array<{ n?: string; a?: string; sp?: string; b?: string }>;
    };
    if (!parsed || !parsed.t || !Array.isArray(parsed.s) || parsed.s.length === 0) {
      return null;
    }
    const city = parsed.c || 'Stad';
    const stops: PubCrawlStop[] = parsed.s
      .map((item, idx) => ({
        id: `stop_shared_${idx + 1}`,
        pubName: (item.n || '').trim(),
        address: (item.a || '').trim() || `Centrum, ${city}`,
        city,
        specialty: (item.sp || '').trim(),
        recommendedBeer: (item.b || '').trim(),
      }))
      .filter((st) => Boolean(st.pubName));

    if (stops.length === 0) return null;

    return {
      id: `crawl_link_${Date.now()}`,
      title: parsed.t,
      city,
      description: parsed.d || `Gedeelde kroegentocht in ${city}`,
      stops,
      sharedBy: parsed.by || 'Een biervriend',
      createdAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function buildGoogleMapsWalkingRouteUrl(crawl: PubCrawl): string {
  if (!crawl.stops || crawl.stops.length === 0) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(crawl.city)}`;
  }
  if (crawl.stops.length === 1) {
    const s = crawl.stops[0];
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${s.pubName}, ${s.address || crawl.city}`
    )}`;
  }
  const first = crawl.stops[0];
  const last = crawl.stops[crawl.stops.length - 1];
  const middle = crawl.stops.slice(1, -1);

  const origin = `${first.pubName}, ${first.address || crawl.city}`;
  const destination = `${last.pubName}, ${last.address || crawl.city}`;
  const waypoints = middle
    .map((s) => `${s.pubName}, ${s.address || crawl.city}`)
    .join('|');

  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  url.searchParams.set('origin', origin);
  url.searchParams.set('destination', destination);
  if (waypoints) {
    url.searchParams.set('waypoints', waypoints);
  }
  url.searchParams.set('travelmode', 'walking');
  return url.toString();
}
