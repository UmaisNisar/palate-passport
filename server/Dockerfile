# Palate Passport API — multi-stage build
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY src/PalatePassport.Api/PalatePassport.Api.csproj src/PalatePassport.Api/
RUN dotnet restore src/PalatePassport.Api/PalatePassport.Api.csproj
COPY src/ src/
RUN dotnet publish src/PalatePassport.Api/PalatePassport.Api.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
ENV ASPNETCORE_URLS=http://+:8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_gcServer=0
EXPOSE 8080
USER $APP_UID
ENTRYPOINT ["dotnet", "PalatePassport.Api.dll"]
