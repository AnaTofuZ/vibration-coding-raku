use lib 'lib';
use Cro::HTTP::Router;
use Cro::HTTP::Server;
use Vibration::Coding::Signal;
use Vibration::Coding::Modes;

my $application = route {
    get -> { static 'dist/index.html' }
    get -> 'ja' { static 'dist/index.html' }
    get -> 'assets', *@path { static 'dist/assets', @path }
    get -> 'style.css' { static 'public/style.css' }
    get -> 'api', 'health' { content 'application/json', { ok => True, runtime => 'mutsu' } }
    get -> 'api', 'haptic', 'candidates' {
        content 'application/json', { candidates => candidates() };
    }
    post -> 'api', 'batches' {
        request-body -> $body {
            my $error = validate-batch($body);
            $error ?? bad-request('application/json', { error => $error })
                !! content('application/json', { accepted => $body<samples>.elems });
        }
    }
    post -> 'api', 'calibrations' {
        request-body -> $body {
            my $result = calibrate($body);
            $result<error>:exists ?? bad-request('application/json', $result)
                !! content('application/json', $result);
        }
    }
    post -> 'api', 'detect' {
        request-body -> $body {
            my $result = $body ~~ Hash
                ?? detect($body<batch>, $body<calibration>, $body<state>, $body<final> // False)
                !! { error => 'Expected a JSON object' };
            $result<error>:exists ?? bad-request('application/json', $result)
                !! content('application/json', $result);
        }
    }
    post -> 'api', 'generate' {
        request-body -> $body {
            my $result = generate($body);
            $result<error>:exists ?? bad-request('application/json', $result)
                !! content('application/json', $result);
        }
    }
    post -> 'api', 'haptic', 'generate' {
        request-body -> $body {
            my $result = haptic-generate($body);
            $result<error>:exists ?? bad-request('application/json', $result)
                !! content('application/json', $result);
        }
    }
};

my $server = Cro::HTTP::Server.new(
    host => %*ENV<HOST> // '0.0.0.0',
    port => (%*ENV<PORT> // 3000).Int,
    application => $application,
);
$server.start;
say "Vibration Coding listening on {(%*ENV<PORT> // 3000)}";
react {
    whenever signal(SIGINT) { $server.stop; exit }
    whenever signal(SIGTERM) { $server.stop; exit }
}
