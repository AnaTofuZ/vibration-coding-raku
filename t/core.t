use lib 'lib';
use Test;
use JSON::Fast;
use Vibration::Coding::Signal;
use Vibration::Coding::Modes;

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

my $token = generate({ mode => 'token', target => 'perl5', strong_at => 4,
    events => pulses('000001010') });
is $token<status>, 'complete', 'token sequence completes a statement';
like $token<source>, /'say "Hello, world!";'/, 'token mode generates Perl 5';
is generate({ mode => 'token', target => 'raku', strong_at => 4,
    events => pulses('000') })<status>, 'incomplete', 'unfinished token statement is marked';

my $dot = { start_t => 0, end_t => 100, peak => 2 };
is generate({ mode => 'morse', target => 'raku', strong_at => 4,
    events => [$dot] })<source>, 'e',
    'Morse dot decodes to e';
is haptic-generate({ target => 'raku', indices => [0, 85] })<source>, '',
    'haptic delete removes the previous character';
is haptic-generate({ target => 'raku', indices => [999] })<error>,
    'Invalid character selection', 'haptic index is validated';

done-testing;
