use lib 'lib';
use Test;
use JSON::Fast;
use Vibration::Coding::Signal;
use Vibration::Coding::Modes;
use Vibration::Coding::Waveform;

my $recording = from-json(slurp 't/fixtures/synthetic-motion.json');
is validate-batch($recording), '', 'synthetic recording is valid';
my %bad-source = $recording.Hash;
%bad-source<source> = 'unknown';
is validate-batch(%bad-source), 'Invalid acceleration source', 'source is checked';
my %bad-order = $recording.Hash;
%bad-order<samples> = [$recording<samples>[1], $recording<samples>[0]];
is validate-batch(%bad-order),
    'Timestamps must increase', 'sample order is checked';

my $quiet = { version => 'v1', source => 'linear',
    samples => (0..39).map(-> $i { { t => $i * 20, x => 0, y => 0, z => 0 } }).Array };
my $calibration = calibrate($quiet);
is $calibration<on>, 1.5, 'quiet calibration has minimum on threshold';
is $calibration<off>, 0.75, 'off threshold provides hysteresis';
my $weak-recording = { version => 'v1', source => 'linear', samples => [
    { t => 0, x => 0, y => 0, z => 0 }, { t => 20, x => 0, y => 0, z => 0 },
    { t => 40, x => 3, y => 0, z => 0 }, { t => 60, x => 0, y => 0, z => 0 },
    { t => 80, x => 0, y => 0, z => 0 },
] };
my $strong-recording = { version => 'v1', source => 'linear', samples => [
    { t => 0, x => 0, y => 0, z => 0 }, { t => 20, x => 0, y => 0, z => 0 },
    { t => 40, x => 8, y => 0, z => 0 }, { t => 60, x => 0, y => 0, z => 0 },
    { t => 80, x => 0, y => 0, z => 0 },
] };
my $guided = calibrate-strength({ calibration => $calibration,
    weak => $weak-recording, strong => $strong-recording });
is $guided<weak_peak>, 3, 'guided calibration measures weak motion';
is $guided<strong_at>, 5.5, 'guided calibration sets the strong threshold between examples';
ok $guided<calibration><on> < 3, 'guided detector threshold admits weak motion';
is detect($weak-recording, $guided<calibration>, Nil, True)<events>.elems,
    1, 'guided threshold detects the weak example';
is signal-level({ batch => $weak-recording, calibration => $guided<calibration>,
    strong_at => $guided<strong_at> })<level>, 'weak', 'live feedback marks the weak example';
is signal-level({ batch => $strong-recording, calibration => $guided<calibration>,
    strong_at => $guided<strong_at> })<level>, 'strong', 'live feedback marks the strong example';
is signal-level({ batch => $quiet, calibration => $guided<calibration>,
    strong_at => $guided<strong_at> })<level>, 'quiet', 'live feedback marks stillness';
is calibrate-strength({ calibration => $calibration,
    weak => $weak-recording, strong => $weak-recording })<error>,
    'Strong motion must be clearly stronger than weak motion', 'indistinct examples are rejected';
my $detected = detect($recording, $calibration, Nil, True);
is $detected<events>.elems, 1, 'synthetic motion becomes one event';
is $detected<events>[0]<start_t>, 200, 'event starts at first threshold crossing';
is $detected<events>[0]<end_t>, 2400, 'final batch closes event';
is detect($recording, $calibration, $detected<state>, False)<error>,
    'Batch overlaps detector state', 'overlapping batches are rejected';

sub pulses(Str $bits) {
    $bits.comb.kv.map(-> $i, $bit {
        { start_t => $i * 300, end_t => $i * 300 + 100, peak => $bit eq '1' ?? 5 !! 2 }
    }).Array
}

my $brainfuck = generate({ mode => 'brainfuck', target => 'raku', strong_at => 4,
    events => pulses('010100') });
is $brainfuck<notation>, '+.', 'three pulses select each Brainf**k instruction';
is $brainfuck<status>, 'complete', 'balanced Brainf**k is complete';
like $brainfuck<source>, /'@tape[$pointer]'/, 'Brainf**k compiles to Raku';
is generate({ mode => 'brainfuck', target => 'raku', strong_at => 4,
    events => pulses('111') })<status>, 'invalid', 'unmatched loop is invalid';
is generate({ mode => 'brainfuck', target => 'raku', strong_at => 4,
    events => pulses('110') })<status>, 'incomplete', 'unclosed loop remains incomplete';
my $nested = generate({ mode => 'brainfuck', target => 'raku', strong_at => 4,
    events => pulses('110110111111') });
is $nested<status>, 'complete', 'Grammar accepts nested empty loops';
like $nested<source>, /'while @tape[$pointer] != 0 {' \n '  while @tape[$pointer] != 0 {'/,
    'nested loops retain indentation';

my $token = generate({ mode => 'token', target => 'perl5', strong_at => 4,
    events => pulses('000001010') });
is $token<status>, 'complete', 'token sequence completes a statement';
like $token<source>, /'say "Hello, world!";'/, 'token mode generates Perl 5';
is generate({ mode => 'token', target => 'raku', strong_at => 4,
    events => pulses('000') })<status>, 'incomplete', 'unfinished token statement is marked';
is generate({ mode => 'token', target => 'raku', strong_at => 4,
    events => pulses('0000') })<message>, '0 pending bit(s)',
    'partial token group keeps its pending bit';

my $dot = { start_t => 0, end_t => 100, peak => 2 };
is generate({ mode => 'morse', target => 'raku', strong_at => 4,
    events => [$dot] })<source>, 'e',
    'Morse dot decodes to e';
is haptic-generate({ target => 'raku', indices => [0, 85] })<source>, '',
    'haptic delete removes the previous character';
is haptic-generate({ target => 'raku', indices => [999] })<error>,
    'Invalid character selection', 'haptic index is validated';

my $real = from-json(slurp 't/fixtures/real-motion-excerpt.json');
my $real-wave = waveform-generate({ target => 'perl5', recording => $real });
is $real-wave<status>, 'complete', 'real Pixel 9a recording generates a waveform';
is $real-wave<sample_count>, $real<samples>.elems, 'real sample count is preserved';
like $real-wave<source>, /'say "'/, 'real waveform selects code snippets';
unlike $real-wave<source>, /'my @wave'/, 'waveform does not emit a numeric array';
is waveform-generate({ target => 'perl5', recording => $real })<source>,
    $real-wave<source>, 'real waveform generation is reproducible';

my $periodic = { version => 'v1', source => 'linear', samples => [
    { t => 0, x => 0, y => 0, z => 0 }, { t => 50, x => 1.5, y => 0, z => 0 },
    { t => 150, x => 9, y => 0, z => 0 }, { t => 250, x => 10.5, y => 0, z => 0 },
    { t => 350, x => 18, y => 0, z => 0 }, { t => 450, x => 19.5, y => 0, z => 0 },
    { t => 550, x => 27, y => 0, z => 0 },
] };
my $loop = waveform-generate({ target => 'raku', recording => $periodic });
is $loop<notation>, '1 5 1 5 1 5 (repeat 2 bins x 3)', 'repeated levels are recognized';
like $loop<source>, /'for 1..3 {'/, 'repeated waveform produces Raku loop';
like $loop<source>, /'say "tap";'/, 'low level selects tap snippet';
like $loop<source>, /'say "shake";'/, 'middle level selects shake snippet';
like waveform-generate({ target => 'perl5', recording => $periodic })<source>,
    /'for (1 .. 3) {'/, 'repeated waveform produces Perl loop';
is waveform-generate({ target => 'raku', recording => $quiet })<status>,
    'incomplete', 'quiet recording does not produce complete source';
my %overlap = $periodic.Hash;
%overlap<samples> = [$periodic<samples>[1], $periodic<samples>[0]];
is waveform-generate({ target => 'raku', recording => %overlap })<error>,
    'Invalid sample', 'out-of-order waveform samples are rejected';

done-testing;
