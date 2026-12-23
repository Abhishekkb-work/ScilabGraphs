# Runtime for one isolated Scilab 2026.1.0 session.
# Build context: /opt/scilab-web/build, prepared by deploy/build-engine.sh
FROM ubuntu:24.04 AS native
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends gcc libc6-dev >/dev/null
COPY halt.c /halt.c
RUN gcc -O2 -Wall -shared -fPIC -o /halt.so /halt.c -ldl -lpthread

FROM ubuntu:24.04
RUN apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
  libasound2t64 libnss3 libnspr4 libgl1 libglu1-mesa libgl1-mesa-dri libegl1 libglx-mesa0 libxrender1 libxtst6 \
  libxi6 libxrandr2 libxcursor1 libxxf86vm1 libxt6 libfontconfig1 libfreetype6 fonts-dejavu-core fonts-liberation \
  libgomp1 libtinfo6 libncurses6 python3-minimal libpython3-stdlib procps xvfb tini >/dev/null \
  && rm -rf /var/lib/apt/lists/* && useradd -u 10001 -m user
ENV LANG=C.UTF-8 LC_ALL=C.UTF-8
# The engine is large and never changes, so it comes before the small files that do.
COPY scilab /opt/scilab
COPY sw /opt/sw
# Compile the helper library with the same engine that will load it.
RUN /opt/scilab/bin/scilab-cli -nb -e 'genlib("swlib","/opt/sw",%t); exit(0)' </dev/null && test -f /opt/sw/lib && chmod -R a+rX /opt/sw
COPY --from=native /halt.so /opt/sw/halt.so
COPY agent.py /opt/sw/agent.py
USER user
WORKDIR /home/user/work
ENTRYPOINT ["/usr/bin/tini","-g","--","python3","-I","/opt/sw/agent.py"]
