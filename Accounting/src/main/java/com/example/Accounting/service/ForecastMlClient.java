package com.example.Accounting.service;

import lombok.Data;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@Service
public class ForecastMlClient {

    private final RestTemplate restTemplate;
    private final String mlServiceUrl;

    public ForecastMlClient(@Value("${ml.service.url:http://127.0.0.1:8001}") String mlServiceBaseUrl) {
        this.restTemplate = new RestTemplate();
        String base = mlServiceBaseUrl.trim().replaceAll("/+$", "");
        if (!base.startsWith("http://") && !base.startsWith("https://")) {
            base = "https://" + base;
        }
        this.mlServiceUrl = base.endsWith("/predict") ? base : base + "/predict";
    }

    public MlPredictResponse predict(MlPredictRequest request) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        
        HttpEntity<MlPredictRequest> entity = new HttpEntity<>(request, headers);
        
        try {
            return restTemplate.postForObject(mlServiceUrl, entity, MlPredictResponse.class);
        } catch (Exception e) {
            System.err.println("Failed to call ML Service: " + e.getMessage());
            return new MlPredictResponse();
        }
    }

    @Data
    public static class MlPredictRequest {
        private String companyId;
        private String forecastType;
        private String category;
        private int monthsAhead;
        private String period = "monthly";
        private List<Map<String, Object>> historicalData;
    }

    @Data
    public static class MlPredictResponse {
        private String category;
        private Map<String, Object> metrics;
        private List<MlPredictionPoint> predictions;
    }

    @Data
    public static class MlPredictionPoint {
        private String month;
        private BigDecimal predictedAmount;
        private BigDecimal lowerBound;
        private BigDecimal upperBound;
    }
}
