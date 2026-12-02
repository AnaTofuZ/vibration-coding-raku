unit module Vibration::Coding::Signal;

sub number($value, $limit, :$signed = False) {
    $value ~~ Numeric && ($signed ?? $value.abs <= $limit !! 0 <= $value <= $limit)
}

sub validate-batch($batch) is export {
    return 'Expected a JSON object' unless $batch ~~ Hash;
    return 'Unsupported format' unless ($batch<version> // '') eq 'v1';
    return 'Invalid acceleration source' unless ($batch<source> // '') eq 'linear' | 'includingGravity';
    my $samples = $batch<samples>;
    return 'Expected 1 to 500 samples' unless $samples ~~ Array && 1 <= $samples.elems <= 500;
    my $last;
    for $samples.list -> $sample {
        return 'Invalid sample' unless $sample ~~ Hash;
        for <t x y z> -> $axis {
            return "Invalid $axis" unless number($sample{$axis}, $axis eq 't' ?? 1e15 !! 1000, :signed);
        }
        return 'Timestamps must increase' if $last.defined && $sample<t> <= $last;
        $last = $sample<t>;
    }
    ''
}

sub median(@values) {
    my @sorted = @values.sort(* <=> *);
    my $middle = @sorted.elems div 2;
    @sorted.elems %% 2 ?? (@sorted[$middle - 1] + @sorted[$middle]) / 2 !! @sorted[$middle]
}

sub calibrate($batch) is export {
    my $error = validate-batch($batch);
    return { error => $error } if $error;
    my @samples = $batch<samples>.list;
    return { error => 'Calibration needs at least 30 quiet samples' } if @samples.elems < 30;
    my %baseline;
    for <x y z> -> $axis { %baseline{$axis} = median(@samples.map(*{$axis})) }
    my @residuals = @samples.map(-> $s {
        sqrt(($s<x> - %baseline<x>) ** 2 + ($s<y> - %baseline<y>) ** 2 + ($s<z> - %baseline<z>) ** 2)
    }).sort(* <=> *);
    my $p95 = @residuals[(0.95 * (@residuals.elems - 1)).Int];
    my $on = (3 * $p95) max 1.5;
    { version => 'v1', source => $batch<source>, baseline => %baseline.Hash,
      noise => $p95, on => $on, off => $on / 2 }
}

sub motion-peak($recording, $calibration) {
    return Nil unless $recording ~~ Hash
        && ($recording<version> // '') eq 'v1'
        && ($recording<source> // '') eq $calibration<source>
        && $recording<samples> ~~ Array
        && 5 <= $recording<samples>.elems <= 6000;
    my $peak = 0;
    my $last;
    for $recording<samples>.list -> $sample {
        return Nil unless $sample ~~ Hash
            && number($sample<t>, 1e15)
            && <x y z>.map(-> $axis { number($sample{$axis}, 1000, :signed) }).all
            && (!$last.defined || $sample<t> > $last);
        my $magnitude = sqrt(<x y z>.map(-> $axis {
            ($sample{$axis} - $calibration<baseline>{$axis}) ** 2
        }).sum);
        $peak = $magnitude if $magnitude > $peak;
        $last = $sample<t>;
    }
    $peak
}

sub calibrate-strength($input) is export {
    return { error => 'Invalid calibration input' } unless $input ~~ Hash;
    my $calibration = $input<calibration>;
    return { error => 'Invalid quiet calibration' } unless $calibration ~~ Hash
        && ($calibration<version> // '') eq 'v1'
        && ($calibration<source> // '') eq 'linear' | 'includingGravity'
        && $calibration<baseline> ~~ Hash
        && <x y z>.map(-> $axis { number($calibration<baseline>{$axis}, 1000, :signed) }).all
        && number($calibration<noise>, 1000);
    my $weak = motion-peak($input<weak>, $calibration);
    my $strong = motion-peak($input<strong>, $calibration);
    return { error => 'Invalid weak or strong recording' } unless $weak.defined && $strong.defined;
    if $weak <= (0.3 max $calibration<noise> * 4) {
        return { error => 'Weak motion is too close to background noise' };
    }
    if $strong < $weak * 1.5 || $strong - $weak < 0.5 {
        return { error => 'Strong motion must be clearly stronger than weak motion' };
    }
    my $on = 0.2 max $calibration<noise> * 3 max $weak * 0.35;
    return { error => 'Weak motion is too close to background noise' } if $on >= $weak * 0.8;
    my %updated = $calibration.Hash;
    %updated<on> = $on;
    %updated<off> = $on / 2;
    { calibration => %updated.Hash, strong_at => ($weak + $strong) / 2,
      weak_peak => $weak, strong_peak => $strong }
}

sub signal-level($input) is export {
    return { error => 'Invalid feedback input' } unless $input ~~ Hash;
    my $batch = $input<batch>;
    my $error = validate-batch($batch);
    return { error => $error } if $error;
    my $calibration = $input<calibration>;
    my $strong-at = $input<strong_at>;
    return { error => 'Invalid feedback calibration' } unless $calibration ~~ Hash
        && ($calibration<version> // '') eq 'v1'
        && ($calibration<source> // '') eq $batch<source>
        && $calibration<baseline> ~~ Hash
        && <x y z>.map(-> $axis { number($calibration<baseline>{$axis}, 1000, :signed) }).all
        && number($calibration<on>, 1000) && $calibration<on> > 0
        && number($strong-at, 1000) && $strong-at > 0;
    my $peak = 0;
    for $batch<samples>.list -> $sample {
        my $magnitude = sqrt(<x y z>.map(-> $axis {
            ($sample{$axis} - $calibration<baseline>{$axis}) ** 2
        }).sum);
        $peak = $magnitude if $magnitude > $peak;
    }
    { level => $peak < $calibration<on> ?? 'quiet'
        !! $peak >= $strong-at ?? 'strong' !! 'weak', peak => $peak }
}

sub detect($batch, $calibration, $state, $final) is export {
    my $error = validate-batch($batch);
    return { error => $error } if $error;
    return { error => 'Invalid calibration' } unless $calibration ~~ Hash
        && ($calibration<version> // '') eq 'v1'
        && ($calibration<source> // '') eq $batch<source>
        && $calibration<baseline> ~~ Hash
        && number($calibration<on>, 1000) && $calibration<on> > 0
        && number($calibration<off>, 1000) && 0 < $calibration<off> < $calibration<on>
        && <x y z>.map(-> $axis { number($calibration<baseline>{$axis}, 1000, :signed) }).all;
    my $previous = $state // { version => 'v1' };
    return { error => 'Invalid detector state' } unless $previous ~~ Hash
        && ($previous<version> // '') eq 'v1'
        && ($previous<last_t>:!exists || number($previous<last_t>, 1e15))
        && ($previous<start_t>:!exists || (number($previous<start_t>, 1e15)
            && number($previous<peak>, 1000) && $previous<last_t>:exists
            && $previous<start_t> <= $previous<last_t>))
        && ($previous<start_t>:exists || $previous<peak>:!exists)
        && ($previous<below_since>:!exists || ($previous<start_t>:exists
            && number($previous<below_since>, 1e15)
            && $previous<start_t> <= $previous<below_since> <= $previous<last_t>));
    return { error => 'Batch overlaps detector state' } if $previous<last_t>:exists
        && $batch<samples>[0]<t> <= $previous<last_t>;

    my %next = $previous.Hash;
    my @events;
    for $batch<samples>.list -> $sample {
        my $base = $calibration<baseline>;
        my $magnitude = sqrt(($sample<x> - $base<x>) ** 2
            + ($sample<y> - $base<y>) ** 2 + ($sample<z> - $base<z>) ** 2);
        if %next<start_t>:!exists {
            if $magnitude >= $calibration<on> {
                %next<start_t> = $sample<t>;
                %next<peak> = $magnitude;
            }
        } else {
            %next<peak> = $magnitude if $magnitude > %next<peak>;
            if $magnitude < $calibration<off> {
                %next<below_since> //= $sample<t>;
                if $sample<t> - %next<below_since> >= 50 {
                    @events.push({ start_t => %next<start_t>, end_t => %next<below_since>, peak => %next<peak> });
                    %next<start_t>:delete;
                    %next<peak>:delete;
                    %next<below_since>:delete;
                }
            } else {
                %next<below_since>:delete;
            }
        }
        %next<last_t> = $sample<t>;
    }
    if $final && %next<start_t>:exists {
        @events.push({ start_t => %next<start_t>, end_t => %next<last_t>, peak => %next<peak> });
        %next<start_t>:delete;
        %next<peak>:delete;
        %next<below_since>:delete;
    }
    { events => @events.Array, state => %next.Hash }
}
