FROM ghcr.io/tokuhirom/mutsu:1.0.0

# Cro's TLS dependency opens unversioned OpenSSL names; the base image has only versioned files.
RUN arch="$(uname -m)" && \
    ln -s libssl.so.3 "/usr/lib/${arch}-linux-gnu/libssl.so" && \
    ln -s libcrypto.so.3 "/usr/lib/${arch}-linux-gnu/libcrypto.so"

WORKDIR /app
COPY app.raku ./
COPY lib/ lib/
COPY dist/ dist/
COPY public/ public/
ENV HOST=0.0.0.0 PORT=3000
EXPOSE 3000
CMD ["mutsu", "-Ilib", "app.raku"]
