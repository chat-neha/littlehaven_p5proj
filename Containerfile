FROM mcr.microsoft.com/dotnet/aspnet:10.0.12@sha256:0fa044f682cb7d93a5a90401a00c626c66f7b00b86922be9441f869eae039f80

WORKDIR /app
COPY publish/ ./

# Session storage lives on a volume so replacing the image never deletes saved games.
USER root
RUN mkdir -p /data/sessions && chown -R app:app /data
USER app
VOLUME ["/data"]

ENV ASPNETCORE_HTTP_PORTS=8080 \
    Storage__DataDirectory=/data/sessions
EXPOSE 8080
ENTRYPOINT ["dotnet", "LittleHaven.Api.dll"]
