// RiScript cheat sheet: every example was run against the vendored RiTa 4.1.0 (RiScript 1.2.5).
// "works: false" entries document things that look like they should work but don't in this version.

export const CHEATS = [
  { group: 'Basics', title: 'Choice', code: 'The [cat | dog | owl] sleeps.', note: 'Pick one option, evenly.' },
  { group: 'Basics', title: 'Weights', code: 'It will [rain (5) | snow] tonight.', note: '(5) makes an option 5× as likely. Here rain ≈ 85%.' },
  { group: 'Basics', title: 'Optional word', code: 'A [| very | strangely] quiet house.', note: 'An empty option makes a word optional. Spaces around options are trimmed.' },
  { group: 'Basics', title: 'Nesting', code: '[[big | old | small] [owl | eagle]].art()', note: 'Choices inside choices; a transform applies to the whole group (a big owl / an old eagle).' },
  { group: 'Basics', title: 'Escapes and comments', code: '// comments are ignored\nTickets cost \\$5 \\[cash only\\].', note: 'Backslash makes $ [ ] literal.' },

  { group: 'Variables', title: 'Dynamic $variable', code: '$c=[red | green | blue | gold]\n$c, $c, $c', note: '$name re-picks every time it is used.' },
  { group: 'Variables', title: 'Static #variable', code: '#hero=[Ava | Bo | Cy]\n#hero met a stranger. #hero ran.', note: '#name picks once per expansion: consistent names in a story.' },
  { group: 'Variables', title: 'Silent inline assignment', code: '{#name=[Mira | Tomas | Ines]}Hello, #name. Goodbye, #name.uc()!', note: '{...} assigns without printing. Works mid-line.' },
  { group: 'Variables', title: 'No immediate repeats', code: '$a=[sun | moon | star]\n$a.nr() $a.nr() $a.nr() $a.nr()', note: '.nr() only works on a $variable or rule, not on a [choice] directly.' },

  { group: 'Transforms', title: 'Built-in transforms', code: '[owl].art() · [wolf].s() · [hello world].ucf() · [loud].uc() · [hi].qq()', note: 'art, s/pluralize, ucf/cap, uc, qq. Chain them: [owl].s().uc()' },
  { group: 'Transforms', title: 'Lab: rhyme and sound', code: 'the [night].rhyme() and the [night].slant(), a [soft].allit() [sea]', note: 'Lab transforms work on the last word. See the Transforms tab.' },
  { group: 'Transforms', title: 'Lab: sound palettes and mosaics', code: 'a [nn].soft() and a [jj].harsh() [nn].dark(); [orange].mosaic()', note: '.soft() .harsh() .dark() .bright() pick words by sound. .eye(), .asson() and .mosaic() give eye rhymes, assonance and two-word rhymes.' },
  { group: 'Transforms', title: 'Lab: meter and syllables', code: 'I [vb].iamb() the [jj].dactyl() [nn].trochee()', note: 'Give a part-of-speech tag (nn vb jj rb, or nns vbd vbg…) or a word.' },
  { group: 'Transforms', title: 'Lab: meaning (WordNet)', code: 'the [dark].syn() [night].syn(), never [light].ant()', note: 'Needs wordtools. Looked up, then re-run with the same seed.' },
  { group: 'Transforms', title: 'Lab: verb forms', code: 'the river [drift].past(), the birds [sing].ing(), she [rise].third()', note: '.past() .third() .ing() .pp() .plural() .a()' },

  { group: 'Gates', title: 'Gate on a static variable', code: '{#mood=[dark | light]}#mood: [ @{ $mood: \'dark\' } the night thickens || the dawn breaks ]', note: 'Gate keys use $ even for #variables. Gate on #variables: a $variable re-picks when the gate reads it.' },
  { group: 'Gates', title: 'One of several (regex)', code: '{#kin=[elf | dwarf | orc]}The #kin is [ @{ $kin: /^(elf|dwarf)$/ } a friend || a stranger ].', note: 'Regex values work. Use them instead of $in.' },
  { group: 'Gates', title: 'Two conditions (AND)', code: '{#time=[day | night]}{#place=[sea | wood]}#time, #place: [ @{ $time: \'night\', $place: \'sea\' } lanterns on the water || nothing stirs ]', note: 'Several keys in one gate must all match.' },
  { group: 'Gates', title: 'Else-if chain', code: '{#w=[rain | snow | sun]}#w: [ @{ $w: \'rain\' } wet || [ @{ $w: \'snow\' } cold || dry ] ]', note: 'Put another gated choice in the || branch.' },
  { group: 'Gates', title: 'Nested gates', code: '{#a=[yes | no]}{#b=[yes | no]}#a/#b: [ @{ $a: \'yes\' } A[ @{ $b: \'yes\' } +B || -b ] || none ]', note: 'Gates can sit inside gated text.' },
  { group: 'Gates', title: 'Numbers: use word buckets', code: '{#threat=[low | high]}Threat #threat: [ @{ $threat: \'high\' } the alarms scream || all quiet ]', note: 'Comparison operators don’t work in this version (see below), so name the levels.' },

  { group: 'Grammar JSON', title: 'Rules object', code: '{\n  "start": "$greeting, $name.",\n  "greeting": "[Hello | Hi | Welcome]",\n  "#name": "[Ava | Bo]"\n}', mode: 'json', note: 'Keys are rule names, start is where expansion begins. A key starting with # is a static rule.' },
  { group: 'Grammar JSON', title: 'Pools', code: '$color $bird', note: 'Names from the Pools tab (e.g. "bird: @birds") work like rules.', pools: 'color: @colors\nbird: @birds' },
  { group: 'Grammar JSON', title: 'Pools: themes, meanings and searches', code: 'the $adj $noun, the $gem', note: '@theme:pos uses all of a theme’s lists. @wordnet: takes words under one meaning (needs wordtools; add &rare for uncommon words, &depth=1 for direct kinds). @search: takes pos, stress, syl, like, sound and palette.', pools: 'adj: @search:pos=jj&palette=soft&syl=2\nnoun: @mystic:nn\ngem: @wordnet:gem.n.02' },

  { group: 'Doesn’t work in RiTa 4.1.0', works: false, title: 'Comparison gates', code: '{#hp=3}[ @{ $hp: { $lt: 5 } } wounded || fine ]', note: '$lt $gt $gte $lte $ne $in $nin $exists $or all evaluate as false. Use equality, regex, or word buckets.' },
  { group: 'Doesn’t work in RiTa 4.1.0', works: false, title: 'Transform arguments', code: '[la].echo(3)', note: 'Arguments are a parse error. The lab uses separate names instead (.syl2(), .iamb()…).' },
  { group: 'Doesn’t work in RiTa 4.1.0', works: false, title: 'Old (a | b) choices', code: 'The (cat | dog) sleeps.', note: 'RiTa 1/2 syntax prints literally. Use [a | b].' },
  { group: 'Doesn’t work in RiTa 4.1.0', works: false, title: 'Gating a $variable', code: '{$t=[dark | light]}$t: [ @{ $t: \'dark\' } grim || bright ]', note: 'The gate re-picks $t, so the label and the branch can disagree. Use {#t=…}.' },
];
