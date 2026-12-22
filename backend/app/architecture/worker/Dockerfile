FROM debian:trixie-slim
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends blender python3-numpy && rm -rf /var/lib/apt/lists/*
COPY *.py /opt/architecture/
ENV HOME=/tmp OMP_NUM_THREADS=2 OPENBLAS_NUM_THREADS=1 BLENDER_DENOISE=0
USER 65532:65532
WORKDIR /out
ENTRYPOINT ["blender","-b","--factory-startup","--disable-autoexec","-t","2","--python-exit-code","1","--python","/opt/architecture/build.py","--","/in/design.json","/out"]
