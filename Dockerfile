# Optional: Habits as a container. The binary has no dependencies, so the final image is just the binary.
FROM golang:1.24-alpine AS build
WORKDIR /src
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o /habits . && mkdir /data

FROM scratch
COPY --from=build /habits /habits
COPY --from=build --chown=10001:10001 /data /data
ENV HABITS_ADDR=:8080 HABITS_DATA=/data
VOLUME /data
EXPOSE 8080
USER 10001:10001
ENTRYPOINT ["/habits"]
