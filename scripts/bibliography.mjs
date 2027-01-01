/** Bibliographic enrichment for titles the reading log names without full catalog data. */

export function normalizeTitle(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|a|an)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function slugId(title, author) {
  const base = `${normalizeTitle(title)}-${normalizeTitle(author || "unknown")}`
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return base.slice(0, 80) || "book";
}

const ENTRIES = [
  // Currently reading / notes
  ["Dune", { author: "Frank Herbert", series: "Dune", seriesIndex: 1, genre: "Science Fiction" }],
  ["What I Saw in America", { author: "G. K. Chesterton", genre: "History" }],
  ["The Annals of America, Vol. 2", { author: "Mortimer J. Adler", series: "The Annals of America", seriesIndex: 2, genre: "History", searchTitle: "Annals of America Resistance and Revolution" }],
  ["The Bear and the Dragon", { author: "Tom Clancy", series: "Jack Ryan", genre: "Thriller" }],
  ["Wind and Truth", { author: "Brandon Sanderson", series: "The Stormlight Archive", seriesIndex: 5, genre: "Fantasy" }],

  // Lewis, Tolkien, classics
  ["Understanding the Arts", { author: "John Hospers", genre: "Philosophy" }],
  ["The World's Last Night", { author: "C. S. Lewis", genre: "Religion", searchTitle: "The World's Last Night and Other Essays" }],
  ["The Weight of Glory", { author: "C. S. Lewis", genre: "Religion" }],
  ["Poems", { author: "C. S. Lewis", genre: "Classics", searchTitle: "Poems C. S. Lewis" }],
  ["The Dark Tower", { author: "C. S. Lewis", genre: "Science Fiction", searchTitle: "The Dark Tower and Other Stories" }],
  ["Medea and Other Plays", { author: "Euripides", genre: "Classics" }],
  ["Euripides V", { author: "Euripides", series: "The Complete Greek Tragedies", genre: "Classics" }],
  ["Four Plays by Aristophanes", { author: "Aristophanes", genre: "Classics", searchTitle: "Four Plays Aristophanes" }],
  ["Aristophanes: Wasps and Other Plays", { author: "Aristophanes", genre: "Classics", searchTitle: "Wasps and Other Plays" }],
  ["The Last Days of Socrates", { author: "Plato", genre: "Philosophy" }],
  ["The Republic", { author: "Plato", genre: "Philosophy" }],
  ["Herodotus: The Histories", { author: "Herodotus", genre: "Classics", searchTitle: "The Histories" }],
  ["Epic of Gilgamesh", { author: "Anonymous", genre: "Classics", searchTitle: "Epic of Gilgamesh" }],
  ["Iliad", { author: "Homer", genre: "Classics", notesHint: "Translation noted in the log: Fagles." }],
  ["Odyssey", { author: "Homer", genre: "Classics", notesHint: "Translation noted in the log: Fagles." }],
  ["Oresteia", { author: "Aeschylus", genre: "Classics" }],
  ["Theban Plays", { author: "Sophocles", genre: "Classics", searchTitle: "The Theban Plays" }],
  ["Oedipus the King", { author: "Sophocles", genre: "Classics" }],
  ["Bacchae", { author: "Euripides", genre: "Classics", searchTitle: "The Bacchae" }],
  ["Clouds", { author: "Aristophanes", genre: "Classics" }],
  ["Wasps", { author: "Aristophanes", genre: "Classics" }],
  ["Birds", { author: "Aristophanes", genre: "Classics", searchTitle: "The Birds Aristophanes" }],
  ["Frogs", { author: "Aristophanes", genre: "Classics", searchTitle: "The Frogs Aristophanes" }],
  ["Lysistrata", { author: "Aristophanes", genre: "Classics" }],
  ["Poetics", { author: "Aristotle", genre: "Philosophy" }],
  ["Meditations", { author: "René Descartes", genre: "Philosophy", searchTitle: "Meditations on First Philosophy" }],
  ["Descartes' Meditations", { author: "René Descartes", genre: "Philosophy", canonicalTitle: "Meditations", searchTitle: "Meditations on First Philosophy" }],
  ["Common Sense", { author: "Thomas Paine", genre: "History" }],
  ["Communist Manifesto", { author: "Karl Marx and Friedrich Engels", genre: "History", searchTitle: "The Communist Manifesto" }],
  ["The Constitution of the United States and Other Founding Documents", { author: "Various", genre: "History" }],
  ["Aristotle for Everybody", { author: "Mortimer J. Adler", genre: "Philosophy" }],

  // Star Trek / Star Wars
  ["Watching the Clock", { author: "Christopher L. Bennett", series: "Star Trek: Department of Temporal Investigations", seriesIndex: 1, genre: "Science Fiction" }],
  ["Forgotten History", { author: "Christopher L. Bennett", series: "Star Trek: Department of Temporal Investigations", seriesIndex: 2, genre: "Science Fiction" }],
  ["The Collectors", { author: "Christopher L. Bennett", series: "Star Trek: Department of Temporal Investigations", seriesIndex: 3, genre: "Science Fiction" }],
  ["Time Lock", { author: "Christopher L. Bennett", series: "Star Trek: Department of Temporal Investigations", seriesIndex: 4, genre: "Science Fiction" }],
  ["Shield of the Gods", { author: "Christopher L. Bennett", series: "Star Trek: Department of Temporal Investigations", seriesIndex: 5, genre: "Science Fiction" }],
  ["Star Trek Voyager: Echoes", { author: "Dean Wesley Smith, Kristine Kathryn Rusch, and Nina Kiriki Hoffman", series: "Star Trek: Voyager", seriesIndex: 15, genre: "Science Fiction", searchTitle: "Echoes Star Trek Voyager" }],
  ["Star Trek: Timetrap", { author: "David Dvorkin", series: "Star Trek", genre: "Science Fiction", searchTitle: "Timetrap" }],
  ["Heir to the Empire", { author: "Timothy Zahn", series: "Star Wars: Thrawn", seriesIndex: 1, genre: "Science Fiction" }],
  ["Dark Force Rising", { author: "Timothy Zahn", series: "Star Wars: Thrawn", seriesIndex: 2, genre: "Science Fiction" }],
  ["The Last Command", { author: "Timothy Zahn", series: "Star Wars: Thrawn", seriesIndex: 3, genre: "Science Fiction" }],
  ["Jedi Search", { author: "Kevin J. Anderson", series: "Star Wars: Jedi Academy", seriesIndex: 1, genre: "Science Fiction" }],
  ["Dark Apprentice", { author: "Kevin J. Anderson", series: "Star Wars: Jedi Academy", seriesIndex: 2, genre: "Science Fiction" }],
  ["Champions of the Force", { author: "Kevin J. Anderson", series: "Star Wars: Jedi Academy", seriesIndex: 3, genre: "Science Fiction" }],
  ["Star Wars X-Wing: Rogue Squadron", { author: "Michael A. Stackpole", series: "Star Wars: X-Wing", seriesIndex: 1, genre: "Science Fiction", searchTitle: "Rogue Squadron" }],
  ["Rogue Squadron", { author: "Michael A. Stackpole", series: "Star Wars: X-Wing", seriesIndex: 1, genre: "Science Fiction", canonicalTitle: "Rogue Squadron", searchTitle: "Rogue Squadron" }],

  // Jack Campbell
  ["Dauntless", { author: "Jack Campbell", series: "The Lost Fleet", seriesIndex: 1, genre: "Science Fiction" }],
  ["Fearless", { author: "Jack Campbell", series: "The Lost Fleet", seriesIndex: 2, genre: "Science Fiction" }],
  ["Courageous", { author: "Jack Campbell", series: "The Lost Fleet", seriesIndex: 3, genre: "Science Fiction" }],
  ["Valiant", { author: "Jack Campbell", series: "The Lost Fleet", seriesIndex: 4, genre: "Science Fiction" }],
  ["Relentless", { author: "Jack Campbell", series: "The Lost Fleet", seriesIndex: 5, genre: "Science Fiction" }],
  ["Victorious", { author: "Jack Campbell", series: "The Lost Fleet", seriesIndex: 6, genre: "Science Fiction" }],
  ["Dreadnaught", { author: "Jack Campbell", series: "The Lost Fleet: Beyond the Frontier", seriesIndex: 1, genre: "Science Fiction" }],
  ["Invincible", { author: "Jack Campbell", series: "The Lost Fleet: Beyond the Frontier", seriesIndex: 2, genre: "Science Fiction" }],
  ["Guardian", { author: "Jack Campbell", series: "The Lost Fleet: Beyond the Frontier", seriesIndex: 3, genre: "Science Fiction" }],
  ["Steadfast", { author: "Jack Campbell", series: "The Lost Fleet: Beyond the Frontier", seriesIndex: 4, genre: "Science Fiction" }],
  ["Leviathan", { author: "Jack Campbell", series: "The Lost Fleet: Beyond the Frontier", seriesIndex: 5, genre: "Science Fiction" }],
  ["Boundless", { author: "Jack Campbell", series: "The Lost Fleet: Outlands", seriesIndex: 1, genre: "Science Fiction" }],
  ["Resolute", { author: "Jack Campbell", series: "The Lost Fleet: Outlands", seriesIndex: 2, genre: "Science Fiction" }],
  ["Implacable", { author: "Jack Campbell", series: "The Lost Fleet: Outlands", seriesIndex: 3, genre: "Science Fiction" }],
  ["Tarnished Knight", { author: "Jack Campbell", series: "The Lost Stars", seriesIndex: 1, genre: "Science Fiction" }],
  ["Perilous Shield", { author: "Jack Campbell", series: "The Lost Stars", seriesIndex: 2, genre: "Science Fiction" }],
  ["Imperfect Sword", { author: "Jack Campbell", series: "The Lost Stars", seriesIndex: 3, genre: "Science Fiction" }],
  ["Shattered Spear", { author: "Jack Campbell", series: "The Lost Stars", seriesIndex: 4, genre: "Science Fiction" }],
  ["Vanguard", { author: "Jack Campbell", series: "The Genesis Fleet", seriesIndex: 1, genre: "Science Fiction" }],
  ["Ascendant", { author: "Jack Campbell", series: "The Genesis Fleet", seriesIndex: 2, genre: "Science Fiction" }],
  ["Triumphant", { author: "Jack Campbell", series: "The Genesis Fleet", seriesIndex: 3, genre: "Science Fiction" }],
  ["In Our Stars", { author: "Jack Campbell", series: "Doomed Earth", seriesIndex: 1, genre: "Science Fiction" }],
  ["Destiny's Way", { author: "Jack Campbell", series: "Doomed Earth", seriesIndex: 2, genre: "Science Fiction" }],

  // Card, Weir, Tolkien, Asimov
  ["Ender's Game", { author: "Orson Scott Card", series: "Ender's Saga", seriesIndex: 1, genre: "Science Fiction" }],
  ["Speaker for the Dead", { author: "Orson Scott Card", series: "Ender's Saga", seriesIndex: 2, genre: "Science Fiction" }],
  ["Xenocide", { author: "Orson Scott Card", series: "Ender's Saga", seriesIndex: 3, genre: "Science Fiction" }],
  ["Children of the Mind", { author: "Orson Scott Card", series: "Ender's Saga", seriesIndex: 4, genre: "Science Fiction" }],
  ["Ender's Shadow", { author: "Orson Scott Card", series: "Shadow Saga", seriesIndex: 1, genre: "Science Fiction" }],
  ["Shadow of the Hegemon", { author: "Orson Scott Card", series: "Shadow Saga", seriesIndex: 2, genre: "Science Fiction" }],
  ["Shadow Puppets", { author: "Orson Scott Card", series: "Shadow Saga", seriesIndex: 3, genre: "Science Fiction" }],
  ["Shadow of the Giant", { author: "Orson Scott Card", series: "Shadow Saga", seriesIndex: 4, genre: "Science Fiction" }],
  ["Shadows in Flight", { author: "Orson Scott Card", series: "Shadow Saga", seriesIndex: 5, genre: "Science Fiction" }],
  ["The Last Shadow", { author: "Orson Scott Card", series: "Shadow Saga", seriesIndex: 6, genre: "Science Fiction" }],
  ["Project Hail Mary", { author: "Andy Weir", genre: "Science Fiction" }],
  ["The Martian", { author: "Andy Weir", genre: "Science Fiction" }],
  ["The Hobbit", { author: "J. R. R. Tolkien", genre: "Fantasy" }],
  ["The Fellowship of the Ring", { author: "J. R. R. Tolkien", series: "The Lord of the Rings", seriesIndex: 1, genre: "Fantasy" }],
  ["Fellowship of the Ring", { author: "J. R. R. Tolkien", series: "The Lord of the Rings", seriesIndex: 1, genre: "Fantasy", canonicalTitle: "The Fellowship of the Ring" }],
  ["The Two Towers", { author: "J. R. R. Tolkien", series: "The Lord of the Rings", seriesIndex: 2, genre: "Fantasy" }],
  ["The Return of the King", { author: "J. R. R. Tolkien", series: "The Lord of the Rings", seriesIndex: 3, genre: "Fantasy" }],
  ["Foundation", { author: "Isaac Asimov", series: "Foundation", seriesIndex: 1, genre: "Science Fiction" }],
  ["Foundation and Empire", { author: "Isaac Asimov", series: "Foundation", seriesIndex: 2, genre: "Science Fiction" }],
  ["Second Foundation", { author: "Isaac Asimov", series: "Foundation", seriesIndex: 3, genre: "Science Fiction" }],
  ["Ringworld", { author: "Larry Niven", series: "Ringworld", seriesIndex: 1, genre: "Science Fiction" }],
  ["The Timeline Wars", { author: "John Barnes", series: "Timeline Wars", genre: "Science Fiction" }],
  ["The Shield of Time", { author: "Poul Anderson", series: "Time Patrol", genre: "Science Fiction" }],
  ["Millennium", { author: "John Varley", genre: "Science Fiction" }],

  // Nonfiction 2026
  ["Lies That Go Unchallenged in Popular Culture", { author: "Charles Colson", genre: "Religion", searchTitle: "Lies That Go Unchallenged in Popular Culture" }],
  ["Rosalina's Storybook", { author: "Nintendo", genre: "Art", isbn: "9781506754901" }],
  ["Heaven", { author: "Randy Alcorn", genre: "Religion" }],
  ["Executive Orders", { author: "Tom Clancy", series: "Jack Ryan", genre: "Thriller" }],
  ["The Wrong Stuff", { author: "John Strausbaugh", genre: "History" }],
  ["The Right Stuff", { author: "Tom Wolfe", genre: "History" }],
  ["Shoot for the Moon", { author: "James Donovan", genre: "History" }],
  ["One Giant Leap", { author: "Charles Fishman", genre: "History" }],
  ["TIME Super Mario special", { author: "TIME", genre: "Art", searchTitle: "TIME Super Mario" }],
  ["Be Mature", { author: "Warren W. Wiersbe", genre: "Religion" }],
  ["Founding Father", { author: "Richard Brookhiser", genre: "History", searchTitle: "Founding Father Rediscovering George Washington" }],
  ["Promise of Blood", { author: "Brian McClellan", series: "Powder Mage", seriesIndex: 1, genre: "Fantasy" }],
  ["The Crimson Campaign", { author: "Brian McClellan", series: "Powder Mage", seriesIndex: 2, genre: "Fantasy" }],
  ["The Autumn Republic", { author: "Brian McClellan", series: "Powder Mage", seriesIndex: 3, genre: "Fantasy" }],
  ["Apollo 13", { author: "Jim Lovell and Jeffrey Kluger", genre: "History", searchTitle: "Lost Moon Apollo 13" }],
  ["Revolutionary Summer", { author: "Joseph J. Ellis", genre: "History" }],
  ["The First Conspiracy", { author: "Brad Meltzer and Josh Mensch", genre: "History" }],
  ["Space 2069", { author: "David Whitehouse", genre: "Science", searchTitle: "Space 2069 After Apollo" }],
  ["Final Frontier", { author: "Brian Clegg", genre: "Science" }],
  ["A Study of Shattered Spells", { author: "Josiah DeGraaf", series: "Chintor's Legacy", seriesIndex: 1, genre: "Fantasy" }],
  ["On Revision", { author: "William Germano", genre: "Writing" }],
  ["Tactics", { author: "Gregory Koukl", genre: "Religion", searchTitle: "Tactics Gregory Koukl" }],
  ["At the Queen's Command", { author: "Michael A. Stackpole", series: "Crown Colonies", seriesIndex: 1, genre: "Fantasy" }],
  ["The British Are Coming", { author: "Rick Atkinson", series: "The Revolution Trilogy", seriesIndex: 1, genre: "History" }],
  ["Out Law", { author: "Jim Butcher", series: "Dresden Files", seriesIndex: 18.75, genre: "Fantasy" }],
  ["Twelve Months", { author: "Jim Butcher", series: "Dresden Files", seriesIndex: 18, genre: "Fantasy" }],

  // 2025
  ["Cursor's Fury", { author: "Jim Butcher", series: "Codex Alera", seriesIndex: 3, genre: "Fantasy" }],
  ["Captain's Fury", { author: "Jim Butcher", series: "Codex Alera", seriesIndex: 4, genre: "Fantasy" }],
  ["Princeps' Fury", { author: "Jim Butcher", series: "Codex Alera", seriesIndex: 5, genre: "Fantasy" }],
  ["First Lord's Fury", { author: "Jim Butcher", series: "Codex Alera", seriesIndex: 6, genre: "Fantasy" }],
  ["Furies of Calderon", { author: "Jim Butcher", series: "Codex Alera", seriesIndex: 1, genre: "Fantasy" }],
  ["Academ's Fury", { author: "Jim Butcher", series: "Codex Alera", seriesIndex: 2, genre: "Fantasy" }],
  ["Saving Leonardo", { author: "Nancy Pearcey", genre: "Religion" }],
  ["Finding Truth", { author: "Nancy Pearcey", genre: "Religion" }],
  ["Dead Man's Hand", { author: "James J. Butcher", series: "The Unorthodox Chronicles", seriesIndex: 1, genre: "Fantasy" }],
  ["Rainbow Six", { author: "Tom Clancy", series: "Jack Ryan", genre: "Thriller" }],
  ["The Hunt for Red October", { author: "Tom Clancy", series: "Jack Ryan", seriesIndex: 1, genre: "Thriller" }],
  ["Hunt for Red October", { author: "Tom Clancy", series: "Jack Ryan", seriesIndex: 1, genre: "Thriller", canonicalTitle: "The Hunt for Red October" }],
  ["Patriot Games", { author: "Tom Clancy", series: "Jack Ryan", genre: "Thriller" }],
  ["The Cardinal of the Kremlin", { author: "Tom Clancy", series: "Jack Ryan", genre: "Thriller" }],
  ["Cardinal of the Kremlin", { author: "Tom Clancy", series: "Jack Ryan", genre: "Thriller", canonicalTitle: "The Cardinal of the Kremlin" }],
  ["Clear and Present Danger", { author: "Tom Clancy", series: "Jack Ryan", genre: "Thriller" }],
  ["The Sum of All Fears", { author: "Tom Clancy", series: "Jack Ryan", genre: "Thriller" }],
  ["Sum of All Fears", { author: "Tom Clancy", series: "Jack Ryan", genre: "Thriller", canonicalTitle: "The Sum of All Fears" }],
  ["Without Remorse", { author: "Tom Clancy", series: "Jack Ryan", genre: "Thriller" }],
  ["Debt of Honor", { author: "Tom Clancy", series: "Jack Ryan", genre: "Thriller" }],
  ["George MacDonald Complete Fairy Tales", { author: "George MacDonald", genre: "Fantasy", searchTitle: "The Complete Fairy Tales George MacDonald" }],
  ["In the Steps of St. Paul", { author: "H. V. Morton", genre: "Religion", searchTitle: "In the Steps of St. Paul" }],
  ["Dominion", { author: "Tom Holland", genre: "History", searchTitle: "Dominion Tom Holland" }],
  ["That Hideous Strength", { author: "C. S. Lewis", series: "Space Trilogy", seriesIndex: 3, genre: "Science Fiction" }],
  ["Out of the Silent Planet", { author: "C. S. Lewis", series: "Space Trilogy", seriesIndex: 1, genre: "Science Fiction" }],
  ["Perelandra", { author: "C. S. Lewis", series: "Space Trilogy", seriesIndex: 2, genre: "Science Fiction" }],
  ["Christian Reflections", { author: "C. S. Lewis", genre: "Religion" }],
  ["Complete Father Brown Stories", { author: "G. K. Chesterton", series: "Father Brown", genre: "Mystery", searchTitle: "The Complete Father Brown" }],
  ["Left Behind", { author: "Tim LaHaye and Jerry B. Jenkins", series: "Left Behind", seriesIndex: 1, genre: "Fiction" }],
  ["Tribulation Force", { author: "Tim LaHaye and Jerry B. Jenkins", series: "Left Behind", seriesIndex: 2, genre: "Fiction" }],
  ["The Gift of Art", { author: "Gene Edward Veith", genre: "Religion" }],
  ["The Humor Code", { author: "Peter McGraw and Joel Warner", genre: "Humor" }],
  ["The Aeronaut's Windlass", { author: "Jim Butcher", series: "The Cinder Spires", seriesIndex: 1, genre: "Fantasy" }],
  ["Aeronaut's Windlass", { author: "Jim Butcher", series: "The Cinder Spires", seriesIndex: 1, genre: "Fantasy", canonicalTitle: "The Aeronaut's Windlass" }],
  ["The Olympian Affair", { author: "Jim Butcher", series: "The Cinder Spires", seriesIndex: 2, genre: "Fantasy" }],
  ["Olympian Affair", { author: "Jim Butcher", series: "The Cinder Spires", seriesIndex: 2, genre: "Fantasy", canonicalTitle: "The Olympian Affair" }],
  ["Warriorborn", { author: "Jim Butcher", series: "The Cinder Spires", seriesIndex: 1.5, genre: "Fantasy" }],
  ["The Hitchhiker's Guide to the Galaxy", { author: "Douglas Adams", series: "The Hitchhiker's Guide to the Galaxy", seriesIndex: 1, genre: "Science Fiction" }],
  ["The Restaurant at the End of the Universe", { author: "Douglas Adams", series: "The Hitchhiker's Guide to the Galaxy", seriesIndex: 2, genre: "Science Fiction" }],
  ["Life, the Universe and Everything", { author: "Douglas Adams", series: "The Hitchhiker's Guide to the Galaxy", seriesIndex: 3, genre: "Science Fiction" }],
  ["So Long, and Thanks for All the Fish", { author: "Douglas Adams", series: "The Hitchhiker's Guide to the Galaxy", seriesIndex: 4, genre: "Science Fiction" }],
  ["Mostly Harmless", { author: "Douglas Adams", series: "The Hitchhiker's Guide to the Galaxy", seriesIndex: 5, genre: "Science Fiction" }],
  ["And Another Thing...", { author: "Eoin Colfer", series: "The Hitchhiker's Guide to the Galaxy", seriesIndex: 6, genre: "Science Fiction" }],
  ["The Colour of Magic", { author: "Terry Pratchett", series: "Discworld", seriesIndex: 1, genre: "Fantasy" }],
  ["Colour of Magic", { author: "Terry Pratchett", series: "Discworld", seriesIndex: 1, genre: "Fantasy", canonicalTitle: "The Colour of Magic" }],
  ["The Light Fantastic", { author: "Terry Pratchett", series: "Discworld", seriesIndex: 2, genre: "Fantasy" }],
  ["Light Fantastic", { author: "Terry Pratchett", series: "Discworld", seriesIndex: 2, genre: "Fantasy", canonicalTitle: "The Light Fantastic" }],
  ["Equal Rites", { author: "Terry Pratchett", series: "Discworld", seriesIndex: 3, genre: "Fantasy" }],
  ["Mort", { author: "Terry Pratchett", series: "Discworld", seriesIndex: 4, genre: "Fantasy" }],
  ["Sourcery", { author: "Terry Pratchett", series: "Discworld", seriesIndex: 5, genre: "Fantasy" }],
  ["Save the Cat", { author: "Blake Snyder", genre: "Writing", searchTitle: "Save the Cat" }],
  ["The 7 Habits of Highly Effective People", { author: "Stephen R. Covey", genre: "Self-help" }],
  ["7 Habits", { author: "Stephen R. Covey", genre: "Self-help", canonicalTitle: "The 7 Habits of Highly Effective People", searchTitle: "The 7 Habits of Highly Effective People" }],
  ["6 Rules Every Man Must Break", { author: "Bill Perkins", genre: "Religion" }],
  ["Making Shapely Fiction", { author: "Jerome Stern", genre: "Writing" }],

  // Narnia and other 2024 expansions
  ["The Lion, the Witch and the Wardrobe", { author: "C. S. Lewis", series: "The Chronicles of Narnia", seriesIndex: 1, genre: "Fantasy" }],
  ["Prince Caspian", { author: "C. S. Lewis", series: "The Chronicles of Narnia", seriesIndex: 2, genre: "Fantasy" }],
  ["The Voyage of the Dawn Treader", { author: "C. S. Lewis", series: "The Chronicles of Narnia", seriesIndex: 3, genre: "Fantasy" }],
  ["The Silver Chair", { author: "C. S. Lewis", series: "The Chronicles of Narnia", seriesIndex: 4, genre: "Fantasy" }],
  ["The Horse and His Boy", { author: "C. S. Lewis", series: "The Chronicles of Narnia", seriesIndex: 5, genre: "Fantasy" }],
  ["The Magician's Nephew", { author: "C. S. Lewis", series: "The Chronicles of Narnia", seriesIndex: 6, genre: "Fantasy" }],
  ["The Last Battle", { author: "C. S. Lewis", series: "The Chronicles of Narnia", seriesIndex: 7, genre: "Fantasy" }],
  ["The Name of the Wind", { author: "Patrick Rothfuss", series: "The Kingkiller Chronicle", seriesIndex: 1, genre: "Fantasy" }],
  ["Name of the Wind", { author: "Patrick Rothfuss", series: "The Kingkiller Chronicle", seriesIndex: 1, genre: "Fantasy", canonicalTitle: "The Name of the Wind" }],
  ["Elantris", { author: "Brandon Sanderson", genre: "Fantasy" }],
  ["Warbreaker", { author: "Brandon Sanderson", genre: "Fantasy" }],
  ["Yumi and the Nightmare Painter", { author: "Brandon Sanderson", genre: "Fantasy" }],
  ["Yumi", { author: "Brandon Sanderson", genre: "Fantasy", canonicalTitle: "Yumi and the Nightmare Painter", searchTitle: "Yumi and the Nightmare Painter" }],
  ["Tress of the Emerald Sea", { author: "Brandon Sanderson", genre: "Fantasy" }],
  ["Tress", { author: "Brandon Sanderson", genre: "Fantasy", canonicalTitle: "Tress of the Emerald Sea", searchTitle: "Tress of the Emerald Sea" }],
  ["The Sunlit Man", { author: "Brandon Sanderson", series: "Cosmere", genre: "Fantasy" }],
  ["Sunlit Man", { author: "Brandon Sanderson", genre: "Fantasy", canonicalTitle: "The Sunlit Man", searchTitle: "The Sunlit Man" }],
  ["Arcanum Unbounded", { author: "Brandon Sanderson", genre: "Fantasy" }],
  ["The Emperor's Soul", { author: "Brandon Sanderson", genre: "Fantasy" }],
  ["Emperor's Soul", { author: "Brandon Sanderson", genre: "Fantasy", canonicalTitle: "The Emperor's Soul" }],
  ["The Rithmatist", { author: "Brandon Sanderson", genre: "Fantasy" }],
  ["Rithmatist", { author: "Brandon Sanderson", genre: "Fantasy", canonicalTitle: "The Rithmatist" }],
  ["The Frugal Wizard's Handbook for Surviving Medieval England", { author: "Brandon Sanderson", genre: "Science Fiction" }],
  ["Frugal Wizard's Handbook", { author: "Brandon Sanderson", genre: "Science Fiction", canonicalTitle: "The Frugal Wizard's Handbook for Surviving Medieval England", searchTitle: "The Frugal Wizard's Handbook for Surviving Medieval England" }],
  ["The Way of Kings", { author: "Brandon Sanderson", series: "The Stormlight Archive", seriesIndex: 1, genre: "Fantasy" }],
  ["Way of Kings", { author: "Brandon Sanderson", series: "The Stormlight Archive", seriesIndex: 1, genre: "Fantasy", canonicalTitle: "The Way of Kings" }],
  ["Words of Radiance", { author: "Brandon Sanderson", series: "The Stormlight Archive", seriesIndex: 2, genre: "Fantasy" }],
  ["Oathbringer", { author: "Brandon Sanderson", series: "The Stormlight Archive", seriesIndex: 3, genre: "Fantasy" }],
  ["Rhythm of War", { author: "Brandon Sanderson", series: "The Stormlight Archive", seriesIndex: 4, genre: "Fantasy" }],
  ["Edgedancer", { author: "Brandon Sanderson", series: "The Stormlight Archive", seriesIndex: 2.5, genre: "Fantasy" }],
  ["Dawnshard", { author: "Brandon Sanderson", series: "The Stormlight Archive", seriesIndex: 3.5, genre: "Fantasy" }],
  ["The Alloy of Law", { author: "Brandon Sanderson", series: "Mistborn", seriesIndex: 4, genre: "Fantasy" }],
  ["Alloy of Law", { author: "Brandon Sanderson", series: "Mistborn", seriesIndex: 4, genre: "Fantasy", canonicalTitle: "The Alloy of Law" }],
  ["Shadows of Self", { author: "Brandon Sanderson", series: "Mistborn", seriesIndex: 5, genre: "Fantasy" }],
  ["The Bands of Mourning", { author: "Brandon Sanderson", series: "Mistborn", seriesIndex: 6, genre: "Fantasy" }],
  ["Bands of Mourning", { author: "Brandon Sanderson", series: "Mistborn", seriesIndex: 6, genre: "Fantasy", canonicalTitle: "The Bands of Mourning" }],
  ["The Lost Metal", { author: "Brandon Sanderson", series: "Mistborn", seriesIndex: 7, genre: "Fantasy" }],
  ["Lost Metal", { author: "Brandon Sanderson", series: "Mistborn", seriesIndex: 7, genre: "Fantasy", canonicalTitle: "The Lost Metal" }],
  ["The Final Empire", { author: "Brandon Sanderson", series: "Mistborn", seriesIndex: 1, genre: "Fantasy" }],
  ["The Well of Ascension", { author: "Brandon Sanderson", series: "Mistborn", seriesIndex: 2, genre: "Fantasy" }],
  ["The Hero of Ages", { author: "Brandon Sanderson", series: "Mistborn", seriesIndex: 3, genre: "Fantasy" }],
  ["Skyward", { author: "Brandon Sanderson", series: "Skyward", seriesIndex: 1, genre: "Science Fiction" }],
  ["Starsight", { author: "Brandon Sanderson", series: "Skyward", seriesIndex: 2, genre: "Science Fiction" }],
  ["Cytonic", { author: "Brandon Sanderson", series: "Skyward", seriesIndex: 3, genre: "Science Fiction" }],
  ["Defiant", { author: "Brandon Sanderson", series: "Skyward", seriesIndex: 4, genre: "Science Fiction" }],
  ["Steelheart", { author: "Brandon Sanderson", series: "The Reckoners", seriesIndex: 1, genre: "Science Fiction" }],
  ["Firefight", { author: "Brandon Sanderson", series: "The Reckoners", seriesIndex: 2, genre: "Science Fiction" }],
  ["Calamity", { author: "Brandon Sanderson", series: "The Reckoners", seriesIndex: 3, genre: "Science Fiction" }],
];

const DRESDEN = [
  "Storm Front", "Fool Moon", "Grave Peril", "Summer Knight", "Death Masks", "Blood Rites",
  "Dead Beat", "Proven Guilty", "White Night", "Small Favor", "Turn Coat", "Changes",
  "Ghost Story", "Cold Days", "Skin Game", "Peace Talks", "Battle Ground",
];
DRESDEN.forEach((title, i) => {
  ENTRIES.push([title, { author: "Jim Butcher", series: "Dresden Files", seriesIndex: i + 1, genre: "Fantasy" }]);
});
ENTRIES.push(["Side Jobs", { author: "Jim Butcher", series: "Dresden Files", seriesIndex: 12.5, genre: "Fantasy" }]);
ENTRIES.push(["Brief Cases", { author: "Jim Butcher", series: "Dresden Files", seriesIndex: 15.5, genre: "Fantasy" }]);

const WOT = [
  ["New Spring", 0],
  ["The Eye of the World", 1],
  ["The Great Hunt", 2],
  ["The Dragon Reborn", 3],
  ["The Shadow Rising", 4],
  ["The Fires of Heaven", 5],
  ["Lord of Chaos", 6],
  ["A Crown of Swords", 7],
  ["The Path of Daggers", 8],
  ["Winter's Heart", 9],
  ["Crossroads of Twilight", 10],
  ["Knife of Dreams", 11],
  ["The Gathering Storm", 12],
  ["Towers of Midnight", 13],
  ["A Memory of Light", 14],
];
for (const [title, seriesIndex] of WOT) {
  ENTRIES.push([title, { author: "Robert Jordan", series: "The Wheel of Time", seriesIndex, genre: "Fantasy" }]);
}

const BY_TITLE = new Map();
for (const [title, meta] of ENTRIES) {
  BY_TITLE.set(normalizeTitle(title), { title, ...meta });
  if (meta.canonicalTitle) BY_TITLE.set(normalizeTitle(meta.canonicalTitle), { title: meta.canonicalTitle, ...meta });
}

export function lookupTitle(title) {
  return BY_TITLE.get(normalizeTitle(title)) || null;
}

export const SERIES_EXPANSIONS = {
  narnia: [
    "The Lion, the Witch and the Wardrobe",
    "Prince Caspian",
    "The Voyage of the Dawn Treader",
    "The Silver Chair",
    "The Horse and His Boy",
    "The Magician's Nephew",
    "The Last Battle",
  ],
  dresdenThroughBattleGround: [...DRESDEN, "Side Jobs", "Brief Cases"],
  wheelOfTime: WOT.map(([title]) => title),
  hitchhikers: [
    "The Hitchhiker's Guide to the Galaxy",
    "The Restaurant at the End of the Universe",
    "Life, the Universe and Everything",
    "So Long, and Thanks for All the Fish",
    "Mostly Harmless",
    "And Another Thing...",
  ],
  skyward: ["Skyward", "Starsight", "Cytonic", "Defiant"],
  reckoners: ["Steelheart", "Firefight", "Calamity"],
  mistbornEra1: ["The Final Empire", "The Well of Ascension", "The Hero of Ages"],
};

export const AUTHOR_ALIASES = {
  butcher: "Jim Butcher",
  "james j butcher": "James J. Butcher",
  "james j. butcher": "James J. Butcher",
  pearcey: "Nancy Pearcey",
  clancy: "Tom Clancy",
  zahn: "Timothy Zahn",
  "k j anderson": "Kevin J. Anderson",
  "k.j. anderson": "Kevin J. Anderson",
  holland: "Tom Holland",
  lewis: "C. S. Lewis",
  "c s lewis": "C. S. Lewis",
  "c.s. lewis": "C. S. Lewis",
  chesterton: "G. K. Chesterton",
  veith: "Gene Edward Veith",
  pratchett: "Terry Pratchett",
  fagles: "Homer",
  hospers: "John Hospers",
  euripides: "Euripides",
  "christopher l bennett": "Christopher L. Bennett",
  "christopher l. bennett": "Christopher L. Bennett",
  "jack campbell": "Jack Campbell",
  "orson scott card": "Orson Scott Card",
  "charles colson": "Charles Colson",
  "jim butcher": "Jim Butcher",
  "andy weir": "Andy Weir",
  "randy alcorn": "Randy Alcorn",
  "tom clancy": "Tom Clancy",
  tolkien: "J. R. R. Tolkien",
  "john strausbaugh": "John Strausbaugh",
  "tom wolfe": "Tom Wolfe",
  "james donovan": "James Donovan",
  "charles fishman": "Charles Fishman",
  plato: "Plato",
  "larry niven": "Larry Niven",
  asimov: "Isaac Asimov",
  "warren wiersbe": "Warren W. Wiersbe",
  "richard brookhiser": "Richard Brookhiser",
  "michael stackpole": "Michael A. Stackpole",
  "brian mcclellan": "Brian McClellan",
  "lovell kluger": "Jim Lovell and Jeffrey Kluger",
  "lovell & kluger": "Jim Lovell and Jeffrey Kluger",
  "joseph ellis": "Joseph J. Ellis",
  "john barnes": "John Barnes",
  "meltzer mensch": "Brad Meltzer and Josh Mensch",
  "meltzer & mensch": "Brad Meltzer and Josh Mensch",
  "david whitehouse": "David Whitehouse",
  "brian clegg": "Brian Clegg",
  "josiah degraaf": "Josiah DeGraaf",
  "william germano": "William Germano",
  "gregory koukl": "Gregory Koukl",
  "david dvorkin": "David Dvorkin",
  "poul anderson": "Poul Anderson",
  "john varley": "John Varley",
  "rick atkinson": "Rick Atkinson",
  "frank herbert": "Frank Herbert",
  "g k chesterton": "G. K. Chesterton",
  "g.k. chesterton": "G. K. Chesterton",
  "mortimer j adler": "Mortimer J. Adler",
  "mortimer j. adler": "Mortimer J. Adler",
};

export function expandAuthor(raw) {
  if (!raw) return "";
  const key = raw.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
  const dotted = raw.toLowerCase().trim();
  return AUTHOR_ALIASES[dotted] || AUTHOR_ALIASES[key] || raw.trim();
}

export function hashColor(text) {
  let h = 2166136261;
  const s = String(text || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hue = Math.abs(h) % 360;
  const sat = 38 + (Math.abs(h >> 8) % 22);
  const lit = 28 + (Math.abs(h >> 16) % 16);
  return hslToHex(hue, sat, lit);
}

function hslToHex(h, s, l) {
  s /= 100;
  l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (x) => Math.round(255 * x).toString(16).padStart(2, "0");
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
}
