unit module Vibration::Coding::Waveform;

sub waveform-generate($input) is export {
    return { error => 'Expected a JSON object' } unless $input ~~ Hash;
    my $target = $input<target> // 'perl5';
    return { error => 'Unknown target' } unless $target eq 'perl5' | 'raku';
    my $recording = $input<recording>;
    return { error => 'Invalid recording' } unless $recording ~~ Hash
        && ($recording<version> // '') eq 'v1'
        && ($recording<source> // '') eq 'linear' | 'includingGravity'
        && $recording<samples> ~~ Array
        && 2 <= $recording<samples>.elems <= 6000;

    my @samples = $recording<samples>.list;
    my $first = @samples[0]<t>;
    my $previous;
    for @samples -> $sample {
        return { error => 'Invalid sample' } unless $sample ~~ Hash
            && $sample<t> ~~ Numeric && 0 <= $sample<t> <= 1e15
            && <x y z>.map(-> $axis { $sample{$axis} ~~ Numeric && $sample{$axis}.abs <= 1000 }).all
            && (!$previous.defined || $sample<t> > $previous<t>);
        $previous = $sample;
    }
    my $duration = @samples[*-1]<t> - $first;
    return { error => 'Recording exceeds 120 seconds' } if $duration > 120_000;

    my @levels = 0 xx (($duration / 100).Int + 1);
    $previous = Nil;
    for @samples -> $sample {
        if $previous.defined && $sample<t> - $previous<t> <= 200 {
            my $change = sqrt(<x y z>.map(-> $axis {
                ($sample{$axis} - $previous{$axis}) ** 2
            }).sum);
            my $level = (($change / 1.5) + 0.5).Int min 9;
            my $index = (($sample<t> - $first) / 100).Int;
            @levels[$index] = $level if $level > @levels[$index];
        }
        $previous = $sample;
    }

    my $notation = @levels.join(' ');
    if @levels.max == 0 {
        return { mode => 'waveform', target => $target, status => 'incomplete',
            notation => $notation, source => '', message => 'No motion in recording',
            sample_count => @samples.elems, event_count => 0 };
    }

    my $period = 0;
    for 2..8 -> $length {
        next unless @levels.elems >= 3 * $length && @levels.elems %% $length;
        my $matches = True;
        for ^@levels.elems -> $i {
            if @levels[$i] != @levels[$i % $length] { $matches = False; last }
        }
        if $matches { $period = $length; last }
    }

    my @lines = $target eq 'perl5' ?? ('use v5.10;', 'use strict;', 'use warnings;') !! ();
    my @phrases = @levels.map(-> $level {
        $level == 0 ?? 'still' !! $level <= 3 ?? 'tap' !! $level <= 6 ?? 'shake' !! 'burst'
    });
    if $period {
        my $repeats = @levels.elems div $period;
        @lines.push($target eq 'perl5' ?? 'for (1 .. ' ~ $repeats ~ ') {' !! 'for 1..' ~ $repeats ~ ' {');
        @lines.append(@phrases[0..^$period].map({ '  say "' ~ $_ ~ '";' }));
        @lines.push('}');
        $notation ~= ' (repeat ' ~ $period ~ ' bins x ' ~ $repeats ~ ')';
    } else {
        @lines.append(@phrases.map({ 'say "' ~ $_ ~ '";' }));
    }
    { mode => 'waveform', target => $target, status => 'complete', notation => $notation,
      source => @lines.join("\n") ~ "\n", message => '',
      sample_count => @samples.elems, event_count => 0 }
}
