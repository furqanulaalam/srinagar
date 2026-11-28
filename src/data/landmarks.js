// Landmark registry: coordinates (OSM, with fallbacks), tour order and short facts.
export const LANDMARKS = [
  {
    id: 'dal', tier: 1, name: 'Dal Lake', ur: 'ڈل', emoji: '🛶', osm: null, lat: 34.112, lon: 74.858, r: 0,
    view: { dist: 2600, height: 700, az: 200 },
    text: 'Srinagar’s lake has four basins: Gagribal, Lokut Dal, Bod Dal and Nigeen. Its surface sits about 1,583 m above sea level and it covers around 18 km² of open water, marsh and floating gardens (“rad”). Houseboats came about in the Dogra era, when outsiders were not allowed to own land in Kashmir.',
    meta: ['~18 km²', 'Surface ≈ 1,583 m', 'Floating vegetable market at dawn'],
  },
  {
    id: 'hazratbal', tier: 1, name: 'Hazratbal Shrine', ur: 'حضرت بل', emoji: '🕌', osm: 'Dargah Hazratbal', lat: 34.1286, lon: 74.8414, r: 160,
    view: { dist: 420, height: 120, az: 110 },
    text: 'The white-marble shrine on the north-western shore of the Dal houses the Moi-e-Muqaddas, a relic revered as a hair of the Prophet Muhammad. It is often called the only domed mosque in a city of pagoda-roofed shrines. The present building was completed in the late 1970s.',
    meta: ['North shore of the Dal', 'Floodlit at night'],
  },
  {
    id: 'university', tier: 1, name: 'University of Kashmir', short: 'University of Kashmir', ur: 'کشمیر یونیورسٹی', emoji: '🎓', osm: null, lat: 34.133898, lon: 74.836048, r: 0,
    view: { dist: 520, height: 210, az: 25 },
    text: 'The university’s main campus spreads over about 247 acres between Hazratbal and the Dal’s western shore. It began in 1948 as the University of Jammu and Kashmir and became the University of Kashmir when the two halves split in 1969. The white tower of the Allama Iqbal Library, in its present building since 1975, stands over hedged lawns, green-roofed departments, the round Convocation Complex and the playing fields; the stone Maulana Rumi Gate opens onto Hazratbal Road.',
    meta: ['Founded 1948', '≈ 247 acres at Hazratbal', 'Allama Iqbal Library'],
  },
  {
    id: 'naseembagh', tier: 2, name: 'Naseem Bagh', short: 'Naseem Bagh', ur: 'نسیم باغ', emoji: '🍂', osm: null, lat: 34.138056, lon: 74.838105, r: 0,
    view: { dist: 380, height: 140, az: 120 },
    text: 'Akbar laid out this chinar garden in 1586, making it one of the oldest Mughal gardens in Kashmir. About 700 of its chinars still stand in rows, their trunks painted white at the foot. It is part of the University of Kashmir’s campus and is kept as a chinar heritage park; it is at its finest when the leaves turn red and gold in October and November.',
    meta: ['Akbar, 1586', '≈ 700 chinars', 'Best in autumn'],
  },
  {
    id: 'shankaracharya', tier: 1, name: 'Shankaracharya Temple', ur: 'شنکر آچاریہ', emoji: '🛕', osm: 'Shankaracharya Temple', lat: 34.0789, lon: 74.8436, r: 80,
    view: { dist: 520, height: 160, az: 300 },
    text: 'The temple stands on Takht-e-Sulaiman hill, about 300 m above the city, and is one of the oldest shrines in the valley. It is dedicated to Shiva. From its stone terrace you can see the Dal, the old city, and on clear days the Pir Panjal range.',
    meta: ['Hilltop ≈ 1,850 m', 'Best at sunrise'],
  },
  {
    id: 'hariparbat', tier: 1, name: 'Hari Parbat', ur: 'کوہِ ماران', emoji: '🏰', osm: 'Hari Parbhat Fort', lat: 34.1059, lon: 74.8161, r: 260,
    view: { dist: 650, height: 220, az: 160 },
    text: 'Also called Koh-e-Maran, the hill is crowned by a Durrani-era fort from the early 1800s and ringed by Akbar’s 16th-century city wall, the Nagar Nagar. Shrines of three faiths sit on its slopes: the Makhdoom Sahib dargah, the Sharika Devi temple and Gurdwara Chatti Patshahi.',
    meta: ['Fort c. 1808', 'Akbar’s wall 1590s'],
  },
  {
    id: 'charchinar', tier: 1, name: 'Char Chinar', ur: 'چار چنار', emoji: '🍁', osm: 'Char Chinar', lat: 34.1032, lon: 74.8667, r: 60,
    view: { dist: 220, height: 60, az: 230 },
    text: 'Rup Lank is a tiny island in the Dal with a chinar tree at each corner, laid out in the Mughal period. Chinars (Platanus orientalis) can live for centuries. Their leaves turn gold, then crimson, through Harud, the Kashmiri autumn.',
    meta: ['Island in Bod Dal', 'Chinar colour changes with the season'],
  },
  {
    id: 'nishat', tier: 1, name: 'Nishat Bagh', ur: 'نشاط باغ', emoji: '⛲', osm: 'Nishat Bagh', lat: 34.1252, lon: 74.8816, r: 330,
    view: { dist: 700, height: 260, az: 255 },
    text: 'The “Garden of Joy” was laid out in 1633 by Asif Khan, brother of Empress Nur Jahan. It is the largest Mughal garden in Kashmir. Its twelve terraces, traditionally linked to the signs of the zodiac, step down from the Zabarwan hills to the Dal, with a water channel and fountains running through the middle.',
    meta: ['1633 CE', '12 terraces'],
  },
  {
    id: 'shalimar', tier: 1, name: 'Shalimar Bagh', ur: 'شالیمار باغ', emoji: '🌺', osm: 'Shalimar Bagh', lat: 34.1496, lon: 74.873, r: 320,
    view: { dist: 650, height: 240, az: 220 },
    text: 'Emperor Jahangir built this garden for Nur Jahan in 1619. Three terraces rise along the Shah Nahar canal, lined with fountains and chinars. The top terrace, once reserved for the royal women, has a black-marble pavilion surrounded by jets of water.',
    meta: ['1619 CE', '3 terraces'],
  },
  {
    id: 'parimahal', tier: 1, name: 'Pari Mahal', ur: 'پری محل', emoji: '✨', osm: 'Parimahal', lat: 34.081, lon: 74.8771, r: 120,
    view: { dist: 300, height: 95, az: 192 },
    text: 'Prince Dara Shikoh built the “Palace of Fairies” in the mid-17th century for his teacher, Mullah Akhund Shah. Its terraces (six, by most counts seven) climb a spur of the Zabarwan behind rubble walls of pointed arches with octagonal bastions at the corners. The top wall has 21 arches, smaller towards the ends, with the two-storey baradari at its centre. The garden is said to have served as a school of astrology and astronomy, which suits a simulation that tracks the real sun, moon and stars. The terraces are lit up at night.',
    meta: ['c. 1650', '6–7 terraces', 'Lit at night'],
  },
  {
    id: 'jamia', tier: 1, name: 'Jamia Masjid', ur: 'جامع مسجد', emoji: '🕌', osm: 'Jamia Masjid', lat: 34.0985, lon: 74.8097, r: 120,
    view: { dist: 420, height: 160, az: 140 },
    text: 'Sultan Sikandar founded Srinagar’s great mosque around 1400 in Nowhatta, in the old city. Its 378 deodar (cedar) pillars hold up the hall around a garden courtyard. Instead of domes it has pagoda-like Kashmiri spires.',
    meta: ['c. 1400', '378 deodar pillars'],
  },
  {
    id: 'ghantaghar', tier: 1, name: 'Ghanta Ghar, Lal Chowk', ur: 'گھنٹہ گھر', emoji: '🕰️', osm: 'Ghanta Ghar', lat: 34.0713, lon: 74.8106, r: 14,
    view: { dist: 160, height: 45, az: 200 },
    text: 'The clock tower stands at Lal Chowk (“Red Square”), the commercial heart of the city. The clock in this simulation shows the real Indian Standard Time, or whatever time you set in the time machine.',
    meta: ['City centre', 'Clock shows IST'],
  },
  {
    id: 'zerobridge', tier: 1, name: 'Zero Bridge', ur: 'زیرو برج', emoji: '🌉', osm: 'Zero Bridge', lat: 34.0699, lon: 74.8301, r: 40,
    view: { dist: 220, height: 50, az: 160 },
    text: 'This wooden span over the Jhelum (the Vyeth) is a local favourite. It has been rebuilt in timber as a footbridge, with carved pavilions over its piers. Downstream, the river passes the old kadals (bridges) of the city: Amira Kadal, Habba Kadal, Fateh Kadal and Zaina Kadal.',
    meta: ['River Jhelum'],
  },
  {
    id: 'tulip', tier: 1, name: 'Tulip Garden', ur: 'ٹیولپ گارڈن', emoji: '🌷', osm: 'Indira Gandhi Memorial Tulip Garden', lat: 34.0967, lon: 74.8809, r: 200,
    view: { dist: 520, height: 170, az: 260 },
    text: 'Asia’s largest tulip garden sits on terraces at the foot of the Zabarwan hills. Its 1.5 million bulbs bloom for a few weeks in late March and April. Set the season to spring to see it.',
    meta: ['Blooms late Mar–Apr'],
  },
  // ---------------------------------------------------------------- Sheikh Bagh, behind the Ghanta Ghar
  {
    id: 'biscoe', name: 'Tyndale Biscoe School', short: 'Tyndale Biscoe School', ur: 'ٹنڈیل بسکو اسکول', emoji: '🚣', osm: null, lat: 34.0710098, lon: 74.8115618, r: 0, tier: 1,
    view: { dist: 190, height: 70, az: 300 },
    text: 'The Church Missionary Society founded this school in 1880, making it one of the oldest in Kashmir. It is named after Canon Cecil Tyndale-Biscoe, who arrived in 1890 and ran it for over half a century. He put sport at the heart of schooling: football, boxing, swimming and rowing on the Dal, along with service to the city in floods, fires and epidemics. His motto, “In All Things Be Men”, appears on the crest as two crossed Kashmiri heart-shaped paddles. The campus at Sheikh Bagh sits right behind the Ghanta Ghar.',
    meta: ['Founded 1880', '“In All Things Be Men”', 'Sheikh Bagh, Lal Chowk'],
  },
  {
    id: 'mallinson', name: 'Mallinson Girls School', short: 'Mallinson Girls School', ur: 'مالنسن گرلز اسکول', emoji: '🏫', osm: null, lat: 34.0700748, lon: 74.8118672, r: 0, tier: 1,
    view: { dist: 170, height: 65, az: 230 },
    text: 'The same mission opened its girls’ school in 1912 at Fateh Kadal in the old city. It later moved here to Sheikh Bagh, beside its brother school, and the two now share one campus. It is named after Muriel Mallinson, a missionary who served the school from 1922 to 1961 and did much to open schooling to the girls of Kashmir.',
    meta: ['Founded 1912', 'Girls’ school', 'Shares the Sheikh Bagh campus'],
  },
  // ---------------------------------------------------------------- the old city on the Jhelum
  {
    id: 'khanqah', name: 'Khanqah-e-Moula', short: 'Khanqah-e-Moula', ur: 'خانقاہِ معلیٰ', emoji: '🕌', osm: null, lat: 34.0912903, lon: 74.8078506, r: 45, tier: 1,
    view: { dist: 230, height: 70, az: 120 }, labelH: 44,
    text: 'The shrine of Mir Sayyid Ali Hamadani, the 14th-century Persian Sufi remembered as Shah-e-Hamadan, stands on the right bank of the Jhelum between Fateh Kadal and Zaina Kadal. Sultan Sikandar first built it in 1395. Fires destroyed it more than once, and the timber building you see was rebuilt in the 18th century. It is a masterpiece of Kashmiri woodwork: carved deodar, tiered roofs topped by an open pavilion and spire, and papier-mâché panels inside. Shah-e-Hamadan is credited with bringing many of Kashmir’s Persian crafts to the valley.',
    meta: ['First built 1395', 'Deodar wood & papier-mâché', 'Right bank of the Jhelum'],
  },
  {
    id: 'patharmasjid', name: 'Pathar Masjid', short: 'Pathar Masjid', ur: 'پتھر مسجد', emoji: '🪨', osm: null, lat: 34.091926, lon: 74.805766, r: 0, tier: 1,
    view: { dist: 220, height: 55, az: 80 },
    text: 'Empress Nur Jahan built this “Stone Mosque” in 1623, facing the Khanqah across the river. In a city of timber shrines it is unusual: it is built of grey limestone in the Mughal style, with a long façade of arches. It is also known as Naev Masheed, the New Mosque.',
    meta: ['1623 CE', 'Built by Nur Jahan', 'Grey limestone'],
  },
  {
    id: 'budshah', name: 'Budshah Tomb', short: 'Budshah Tomb', ur: 'بڈشاہ', emoji: '🏛️', osm: null, lat: 34.095104, lon: 74.806182, r: 0, tier: 2,
    view: { dist: 170, height: 55, az: 150 },
    text: 'A brick tomb with five domes near Zaina Kadal, built for the mother of Sultan Zain-ul-Abidin (r. 1418–1470). The people called him “Budshah”, the Great King, for his tolerance and his patronage of crafts and learning. The Sultan himself lies in the walled graveyard beside it.',
    meta: ['15th century', 'Brick with five domes'],
  },
  {
    id: 'raghunath', name: 'Raghunath Mandir', short: 'Raghunath Mandir', ur: 'رگھوناتھ مندر', emoji: '🛕', osm: null, lat: 34.085596, lon: 74.805663, r: 0, tier: 2,
    view: { dist: 170, height: 50, az: 100 },
    text: 'A Dogra-era temple to Lord Rama on the bank of the Jhelum near Fateh Kadal. It was built in the 19th century under the Dogra Maharajas, whose temples are known for their tall, tapering spires.',
    meta: ['Dogra era, 19th century', 'Jhelum riverfront'],
  },
  {
    id: 'shergarhi', name: 'Sher Garhi Palace', short: 'Sher Garhi', ur: 'شیر گڑھی', emoji: '🏰', osm: null, lat: 34.07322, lon: 74.80576, r: 0, tier: 2,
    view: { dist: 330, height: 110, az: 110 },
    text: 'Sher Garhi began as a fort that the Afghan governor Amir Khan Jawan Sher built on the Jhelum in the 1770s. It later became the palace of the Dogra Maharajas and then housed government offices. Its riverside block now holds the City Museum.',
    meta: ['Afghan fort, 1770s', 'Dogra palace'],
  },
  {
    id: 'dastgeer', name: 'Dastgeer Sahib', short: 'Dastgeer Sahib', ur: 'دستگیر صاحب', emoji: '🕌', osm: null, lat: 34.0929067, lon: 74.8174451, r: 45, tier: 2,
    view: { dist: 220, height: 70, az: 200 },
    text: 'This shrine in Khanyar is dedicated to the 12th-century saint Sheikh Abdul Qadir Jilani of Baghdad. A fire destroyed the old timber shrine in 2012, and it has since been rebuilt in the traditional style with tiered roofs and carved woodwork.',
    meta: ['Khanyar', 'Rebuilt after the 2012 fire'],
  },
  {
    id: 'aalimasjid', name: 'Aali Masjid', short: 'Aali Masjid', ur: 'عالی مسجد', emoji: '🕌', osm: null, lat: 34.1048996, lon: 74.7941393, r: 55, tier: 2,
    view: { dist: 260, height: 80, az: 140 },
    text: 'One of the oldest and largest mosques in Srinagar. It stands at the edge of the Eidgah ground and dates from the 15th century, under the Shah Mir sultans. Its long timber hall is crowned by a Kashmiri spire.',
    meta: ['15th century', 'Eidgah'],
  },
  // ---------------------------------------------------------------- Hari Parbat slopes
  {
    id: 'makhdoom', name: 'Makhdoom Sahib', short: 'Makhdoom Sahib', ur: 'مخدوم صاحب', emoji: '🕌', osm: null, lat: 34.10353, lon: 74.81507, r: 45, tier: 1,
    view: { dist: 230, height: 60, az: 15 },
    text: 'On the southern slope of Hari Parbat, below the fort, is the shrine of Sheikh Hamza Makhdoom, a 16th-century Sufi saint revered as Mehboob-ul-Alam. A long flight of steps climbs to its colonnaded halls. Nearby are the ruins of the Akhund Mullah Shah mosque, and further along the hill the Sharika Devi temple and Gurdwara Chatti Patshahi.',
    meta: ['16th-century saint', 'Hari Parbat'],
  },
  {
    id: 'akhund', name: 'Akhund Mullah Shah Mosque', short: 'Mullah Shah Mosque', ur: 'آخوند ملا شاہ', emoji: '🧱', osm: null, lat: 34.1035022, lon: 74.8171736, r: 40, tier: 2,
    view: { dist: 170, height: 50, az: 25 },
    text: 'Prince Dara Shikoh built this grey-stone mosque in 1649 for his spiritual teacher, Mullah Shah Badakhshi, the same teacher for whom he built Pari Mahal. It is now a roofless ruin on the slope of Hari Parbat.',
    meta: ['1649 CE', 'Built by Dara Shikoh', 'Ruin'],
  },
  {
    id: 'sharika', name: 'Sharika Devi Temple', short: 'Sharika Devi', ur: 'شارکا دیوی', emoji: '🛕', osm: null, lat: 34.1086086, lon: 74.8161154, r: 25, tier: 2,
    view: { dist: 150, height: 55, az: 250 },
    text: 'Sharika, a form of the goddess Durga, is the presiding deity of Srinagar. On the western slope of Hari Parbat she is worshipped as a large rock (the Shila) smeared with vermilion. Kashmiri Pandits gather here on Navreh, the Kashmiri new year.',
    meta: ['Hari Parbat, west slope', 'Navreh festival'],
  },
  {
    id: 'chattipatshahi', name: 'Gurdwara Chatti Patshahi', short: 'Chatti Patshahi', ur: 'گوردوارہ چھٹی پادشاہی', emoji: '🪯', osm: null, lat: 34.1029692, lon: 74.8220076, r: 35, tier: 2,
    view: { dist: 160, height: 50, az: 100 },
    text: 'This gurdwara by the Kathi Darwaza marks the visit of Guru Hargobind, the sixth Sikh Guru, to Kashmir in the early 17th century. Its name means “of the sixth king”. The saffron Nishan Sahib flag flies above it.',
    meta: ['Sixth Sikh Guru', 'Near Kathi Darwaza'],
  },
  {
    id: 'kathidarwaza', name: 'Kathi Darwaza', short: 'Kathi Darwaza', ur: 'کاٹھی دروازہ', emoji: '🚪', osm: 'Kathi Darwaza', lat: 34.10381, lon: 74.82148, r: 20, tier: 2,
    view: { dist: 110, height: 28, az: 65 },
    text: 'The main gate of the wall Emperor Akbar built around Hari Parbat in the 1590s, the “Nagar Nagar”. It is a sturdy stone gateway with a Persian inscription, and it still carries traffic through its arch.',
    meta: ['Akbar’s wall, 1590s', 'Stone gateway'],
  },
  // ---------------------------------------------------------------- the Dal & Zabarwan
  {
    id: 'cheshmeshahi', name: 'Cheshme Shahi', short: 'Cheshme Shahi', ur: 'چشمہ شاہی', emoji: '💧', osm: null, lat: 34.08603, lon: 74.88689, r: 90, tier: 1,
    view: { dist: 210, height: 70, az: 290 },
    text: 'The “Royal Spring” is the smallest of Srinagar’s Mughal gardens. Ali Mardan Khan, Shah Jahan’s governor, laid it out in 1632 around a freshwater spring high on the Zabarwan slopes. Its three terraces step down from the spring house, and the water is still prized for its taste.',
    meta: ['1632 CE', '3 terraces', 'Natural spring'],
  },
  {
    id: 'foreshore', name: 'Foreshore Road', short: 'Foreshore Road', ur: 'فورشور روڈ', emoji: '🛣️', osm: null, lat: 34.13255, lon: 74.87255, r: 0, tier: 2,
    view: { dist: 280, height: 60, az: 340 }, labelH: 16,
    text: 'Where the Boulevard ends at Nishat, the Foreshore Road takes over and follows the quieter northern shore of the Dal for about 5 km, past Telbal to Hazratbal. A stone-walled promenade with chinars and benches runs along the water, and it has some of the widest views across the lake to the Zabarwan hills. It is a favourite for evening walks and drives, and after dusk its lamps trace the shoreline.',
    meta: ['≈ 5 km of lakefront', 'Nishat → Hazratbal', 'Lamps after dusk'],
  },
  {
    id: 'nehrupark', name: 'Nehru Park', short: 'Nehru Park', ur: 'نہرو پارک', emoji: '🌳', osm: 'Nehru Park', lat: 34.08787, lon: 74.84768, r: 0, tier: 2,
    view: { dist: 260, height: 70, az: 200 },
    text: 'A small island park in the Dal, a short shikara ride from the Boulevard ghats. Nearby, a heritage houseboat serves as a working post office, often called the world’s only floating post office.',
    meta: ['Island in the Dal', 'Floating post office nearby'],
  },
  {
    id: 'ghats', name: 'Boulevard Ghats', short: 'Boulevard Ghats', ur: 'گھاٹ', emoji: '🛶', osm: null, lat: 34.0874, lon: 74.8409, r: 0, tier: 1,
    view: { dist: 320, height: 60, az: 200 }, labelH: 14,
    text: 'Numbered stone ghats line the Boulevard along the Dal, from Ghat No. 1 at Dal Gate to beyond Nehru Park. At each one, shikaras with flowered canopies wait to row visitors out to the houseboats and floating gardens. They look their best at sunset, when the lamps come on.',
    meta: ['Ghats 1–21', 'Shikara rides'],
  },
];

export const TOUR = ['dal', 'ghats', 'shankaracharya', 'ghantaghar', 'biscoe', 'zerobridge', 'khanqah', 'patharmasjid', 'jamia', 'makhdoom', 'hariparbat', 'hazratbal', 'university', 'charchinar', 'nishat', 'shalimar', 'cheshmeshahi', 'parimahal', 'tulip'];
